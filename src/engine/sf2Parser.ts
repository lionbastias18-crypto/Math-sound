/**
 * Real RIFF SoundFont SF2 & SF3 parser.
 * Extracts INFO metadata, sdta/smpl PCM or compressed Vorbis sample data,
 * and pdta preset/instrument/sample headers so imported SoundFonts are genuinely playable.
 */

export interface SF2PresetInfo {
  name: string;
  bank: number;
  program: number;
  baseMidi: number;
  sampleRate: number;
  loopStart: number;
  loopEnd: number;
  pcmStart: number;
  pcmEnd: number;
  sampleType: number; // bit 4 (0x10) indicates Ogg Vorbis in SF3
}

export interface ParsedSoundFont {
  name: string;
  version: string;
  format: 'sf2' | 'sf3';
  presets: SF2PresetInfo[];
  rawSmpl: ArrayBuffer;
}

function readFourCC(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}

function readNullTerminatedString(bytes: Uint8Array, start: number, maxLen: number): string {
  let end = start;
  while (end < start + maxLen && end < bytes.length && bytes[end] !== 0) {
    end++;
  }
  return new TextDecoder('latin1').decode(bytes.subarray(start, end)).trim();
}

export function parseSoundFont(buffer: ArrayBuffer): ParsedSoundFont {
  if (buffer.byteLength < 64) {
    throw new Error('El archivo SoundFont es demasiado pequeño o está dañado.');
  }

  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  const riff = readFourCC(view, 0);
  const sfbk = readFourCC(view, 8);
  if (riff !== 'RIFF' || sfbk !== 'sfbk') {
    throw new Error('Cabecera RIFF/sfbk inválida. Solo se admiten SoundFonts SF2/SF3 válidos.');
  }

  let name = 'SoundFont';
  let majorVer = 2;
  let minorVer = 1;
  let smplOffset = 0;
  let smplSize = 0;

  let phdrOff = 0;
  let phdrSize = 0;
  let pbagOff = 0;
  let pbagSize = 0;
  let pgenOff = 0;
  let pgenSize = 0;
  let instOff = 0;
  let instSize = 0;
  let ibagOff = 0;
  let ibagSize = 0;
  let igenOff = 0;
  let igenSize = 0;
  let shdrOff = 0;
  let shdrSize = 0;

  // Walk top-level LIST chunks
  let offset = 12;
  while (offset + 8 <= buffer.byteLength) {
    const id = readFourCC(view, offset);
    const size = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;

    if (id === 'LIST' && dataStart + 4 <= buffer.byteLength) {
      const listType = readFourCC(view, dataStart);
      let sub = dataStart + 4;
      const listEnd = Math.min(buffer.byteLength, dataStart + size);

      while (sub + 8 <= listEnd) {
        const sid = readFourCC(view, sub);
        const ssize = view.getUint32(sub + 4, true);
        const sdata = sub + 8;

        if (listType === 'INFO') {
          if (sid === 'INAM') name = readNullTerminatedString(bytes, sdata, ssize) || name;
          if (sid === 'ifil' && ssize >= 4) {
            majorVer = view.getUint16(sdata, true);
            minorVer = view.getUint16(sdata + 2, true);
          }
        } else if (listType === 'sdta') {
          if (sid === 'smpl') {
            smplOffset = sdata;
            smplSize = Math.min(ssize, buffer.byteLength - sdata);
          }
        } else if (listType === 'pdta') {
          switch (sid) {
            case 'phdr': phdrOff = sdata; phdrSize = ssize; break;
            case 'pbag': pbagOff = sdata; pbagSize = ssize; break;
            case 'pgen': pgenOff = sdata; pgenSize = ssize; break;
            case 'inst': instOff = sdata; instSize = ssize; break;
            case 'ibag': ibagOff = sdata; ibagSize = ssize; break;
            case 'igen': igenOff = sdata; igenSize = ssize; break;
            case 'shdr': shdrOff = sdata; shdrSize = ssize; break;
          }
        }
        sub += 8 + ssize + (ssize % 2);
      }
    }

    offset += 8 + size + (size % 2);
  }

  if (smplSize === 0 || shdrSize < 46) {
    throw new Error('El SoundFont no contiene muestras de audio utilizables (chunks smpl/shdr).');
  }

  const rawSmpl = buffer.slice(smplOffset, smplOffset + smplSize);

  // Parse sample headers (shdr: 46 bytes each)
  const sampleCount = Math.floor(shdrSize / 46) - 1; // last is EOS
  const samples: Array<{
    name: string;
    start: number;
    end: number;
    startLoop: number;
    endLoop: number;
    sampleRate: number;
    originalPitch: number;
    sampleType: number;
  }> = [];

  let hasCompressedOgg = false;
  for (let i = 0; i < Math.max(0, sampleCount); i++) {
    const o = shdrOff + i * 46;
    if (o + 46 > buffer.byteLength) break;
    const sampleType = view.getUint16(o + 44, true);
    if ((sampleType & 0x10) !== 0) hasCompressedOgg = true;
    samples.push({
      name: readNullTerminatedString(bytes, o, 20) || `Sample ${i + 1}`,
      start: view.getUint32(o + 20, true),
      end: view.getUint32(o + 24, true),
      startLoop: view.getUint32(o + 28, true),
      endLoop: view.getUint32(o + 32, true),
      sampleRate: view.getUint32(o + 36, true) || 44100,
      originalPitch: view.getUint8(o + 40),
      sampleType,
    });
  }

  // Parse ibag -> igen to map instrument index -> sampleId (genOper 53)
  const instCount = instSize >= 22 ? Math.floor(instSize / 22) - 1 : 0;
  const ibagCount = Math.floor(ibagSize / 4);
  const igenCount = Math.floor(igenSize / 4);
  const instToSample = new Map<number, number>();
  const instToRoot = new Map<number, number>();

  for (let i = 0; i < instCount; i++) {
    const bagStart = view.getUint16(instOff + i * 22 + 20, true);
    const bagEnd = view.getUint16(instOff + (i + 1) * 22 + 20, true);
    for (let b = bagStart; b < bagEnd && b < ibagCount - 1; b++) {
      const gStart = view.getUint16(ibagOff + b * 4, true);
      const gEnd = view.getUint16(ibagOff + (b + 1) * 4, true);
      for (let g = gStart; g < gEnd && g < igenCount; g++) {
        const oper = view.getUint16(igenOff + g * 4, true);
        const amt = view.getUint16(igenOff + g * 4 + 2, true);
        if (oper === 58 && !instToRoot.has(i)) {
          instToRoot.set(i, amt & 0x7f);
        }
        if (oper === 53 && !instToSample.has(i)) {
          instToSample.set(i, amt);
        }
      }
    }
  }

  // Parse phdr (38 bytes each) -> pbag -> pgen to map preset -> instrument (genOper 41)
  const phdrCount = phdrSize >= 38 ? Math.floor(phdrSize / 38) - 1 : 0;
  const pbagCount = Math.floor(pbagSize / 4);
  const pgenCount = Math.floor(pgenSize / 4);

  const presets: SF2PresetInfo[] = [];
  for (let i = 0; i < phdrCount && presets.length < 48; i++) {
    const o = phdrOff + i * 38;
    const pname = readNullTerminatedString(bytes, o, 20) || `Preset ${i + 1}`;
    const program = view.getUint16(o + 20, true);
    const bank = view.getUint16(o + 22, true);
    const bagStart = view.getUint16(o + 24, true);
    const bagEnd = view.getUint16(o + 38 + 24, true);

    let instIdx: number | undefined;
    for (let b = bagStart; b < bagEnd && b < pbagCount - 1; b++) {
      const gStart = view.getUint16(pbagOff + b * 4, true);
      const gEnd = view.getUint16(pbagOff + (b + 1) * 4, true);
      for (let g = gStart; g < gEnd && g < pgenCount; g++) {
        const oper = view.getUint16(pgenOff + g * 4, true);
        if (oper === 41) {
          instIdx = view.getUint16(pgenOff + g * 4 + 2, true);
          break;
        }
      }
      if (instIdx !== undefined) break;
    }

    const sampleIdx = instIdx !== undefined ? instToSample.get(instIdx) : undefined;
    const smp = sampleIdx !== undefined ? samples[sampleIdx] : samples[i % Math.max(1, samples.length)];
    if (!smp) continue;

    const rootOverride = instIdx !== undefined ? instToRoot.get(instIdx) : undefined;
    const baseMidi = rootOverride ?? (smp.originalPitch <= 127 ? smp.originalPitch : 60);

    presets.push({
      name: pname,
      bank,
      program,
      baseMidi,
      sampleRate: smp.sampleRate,
      loopStart: smp.startLoop,
      loopEnd: smp.endLoop,
      pcmStart: smp.start,
      pcmEnd: smp.end,
      sampleType: smp.sampleType,
    });
  }

  // Fallback: if no presets found, expose raw samples directly
  if (presets.length === 0) {
    for (let i = 0; i < Math.min(samples.length, 32); i++) {
      const smp = samples[i];
      presets.push({
        name: smp.name,
        bank: 0,
        program: i,
        baseMidi: smp.originalPitch <= 127 ? smp.originalPitch : 60,
        sampleRate: smp.sampleRate,
        loopStart: smp.startLoop,
        loopEnd: smp.endLoop,
        pcmStart: smp.start,
        pcmEnd: smp.end,
        sampleType: smp.sampleType,
      });
    }
  }

  return {
    name,
    version: `${majorVer}.${minorVer}`,
    format: hasCompressedOgg || majorVer >= 3 ? 'sf3' : 'sf2',
    presets,
    rawSmpl,
  };
}

/**
 * Decodes a single SoundFont preset sample into a Web Audio AudioBuffer.
 * Supports both uncompressed 16-bit PCM (SF2) and Ogg Vorbis chunks (SF3).
 */
export async function decodeSoundFontSample(
  ctx: BaseAudioContext,
  rawSmpl: ArrayBuffer,
  preset: SF2PresetInfo
): Promise<AudioBuffer> {
  const isOgg = (preset.sampleType & 0x10) !== 0;

  if (isOgg) {
    // In SF3, pcmStart/pcmEnd are byte offsets into the smpl chunk
    const startByte = Math.max(0, Math.min(rawSmpl.byteLength, preset.pcmStart));
    const endByte = Math.max(startByte + 1, Math.min(rawSmpl.byteLength, preset.pcmEnd));
    const oggSlice = rawSmpl.slice(startByte, endByte);
    return ctx.decodeAudioData(oggSlice);
  }

  // In SF2, pcmStart/pcmEnd are 16-bit sample frame indices
  const totalFrames = Math.floor(rawSmpl.byteLength / 2);
  const startFrame = Math.max(0, Math.min(totalFrames - 1, preset.pcmStart));
  const endFrame = Math.max(startFrame + 1, Math.min(totalFrames, preset.pcmEnd));
  const length = Math.min(endFrame - startFrame, preset.sampleRate * 12); // safety cap 12s per preset

  const sr = Math.max(8000, Math.min(96000, preset.sampleRate || 44100));
  const audioBuffer = ctx.createBuffer(1, length, sr);
  const ch = audioBuffer.getChannelData(0);
  const view = new DataView(rawSmpl);
  for (let i = 0; i < length; i++) {
    const sample16 = view.getInt16((startFrame + i) * 2, true);
    ch[i] = sample16 / 32768;
  }
  return audioBuffer;
}
