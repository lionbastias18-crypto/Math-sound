import type { CustomFunction, CustomVariable, MathEvalResult, MathSamplePoint } from '../types/studio';

/**
 * Safe recursive-descent mathematical AST parser and evaluator.
 * Never uses eval, new Function, or arbitrary JS execution.
 */

type TokenType =
  | 'number'
  | 'ident'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'lbrace'
  | 'rbrace'
  | 'comma'
  | 'semi'
  | 'eof';

interface Token {
  type: TokenType;
  value: string;
  pos: number;
}

type ASTNode =
  | { type: 'num'; value: number }
  | { type: 'var'; name: string }
  | { type: 'unary'; op: string; arg: ASTNode }
  | { type: 'factorial'; arg: ASTNode }
  | { type: 'binary'; op: string; left: ASTNode; right: ASTNode }
  | { type: 'call'; name: string; args: ASTNode[] }
  | { type: 'piecewise'; branches: Array<{ cond: ASTNode; value: ASTNode }>; fallback: ASTNode };

const MAX_TOKENS = 400;
const MAX_DEPTH = 32;
const MAX_OPS_PER_EVAL = 2500;
const MAX_FACTORIAL = 170;

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  phi: (1 + Math.sqrt(5)) / 2,
  tau: Math.PI * 2,
};

const KNOWN_FUNCTIONS = new Set([
  'sin', 'sen', 'cos', 'tan', 'tg',
  'asin', 'arcsin', 'acos', 'arccos', 'atan', 'arctan', 'atan2',
  'sinh', 'cosh', 'tanh',
  'sqrt', 'raiz', 'cbrt', 'root',
  'log', 'log10', 'log2', 'ln', 'exp',
  'floor', 'ceil', 'round', 'trunc',
  'mod', 'abs', 'sign', 'min', 'max', 'clamp', 'pow',
  'step', 'pulse', 'tri', 'saw', 'square', 'if', 'piecewise', 'rand',
]);

function normalizeFormula(raw: string): string {
  let s = raw.trim();
  // Replace Unicode math symbols with ASCII equivalents
  s = s
    .replace(/[−–—]/g, '-')
    .replace(/[·×∙]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/[π]/gi, 'pi')
    .replace(/[φΦ]/g, 'phi')
    .replace(/[τ]/g, 'tau')
    .replace(/[≤]/g, '<=')
    .replace(/[≥]/g, '>=')
    .replace(/[≠]/g, '!=')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/√\s*([a-zA-Z0-9_.]+)/g, 'sqrt($1)');

  // Normalize superscripts used in labels/exponents
  s = s
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁴/g, '^4')
    .replace(/₀/g, '0')
    .replace(/₁/g, '1')
    .replace(/₂/g, '2')
    .replace(/₃/g, '3')
    .replace(/₄/g, '4')
    .replace(/₅/g, '5')
    .replace(/₆/g, '6')
    .replace(/₇/g, '7')
    .replace(/₈/g, '8')
    .replace(/₉/g, '9');

  // Strip leading assignment like "y1 = ..." or "f(x) = ..."
  const assignMatch = s.match(/^[a-zA-Z][a-zA-Z0-9_]*\s*(?:\(\s*[a-zA-Z]\s*\))?\s*=(?!=)\s*/);
  if (assignMatch) {
    s = s.slice(assignMatch[0].length).trim();
  }
  return s;
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    if (tokens.length > MAX_TOKENS) {
      throw new Error('La fórmula es demasiado larga (límite de seguridad excedido).');
    }
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < input.length && /[0-9]/.test(input[i + 1]))) {
      let numStr = '';
      let hasDot = false;
      while (i < input.length && (/[0-9]/.test(input[i]) || (input[i] === '.' && !hasDot))) {
        if (input[i] === '.') hasDot = true;
        numStr += input[i++];
      }
      // Scientific notation e.g. 1e-3
      if (i < input.length && (input[i] === 'e' || input[i] === 'E') && /[0-9+-]/.test(input[i + 1] || '')) {
        numStr += input[i++];
        if (input[i] === '+' || input[i] === '-') numStr += input[i++];
        while (i < input.length && /[0-9]/.test(input[i])) {
          numStr += input[i++];
        }
      }
      tokens.push({ type: 'number', value: numStr, pos: i });
      continue;
    }

    // Identifiers (variables, constants, functions)
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) {
        id += input[i++];
      }
      // Split glued constant+function like "pifloor" or "2pi" already handled; check "pi" prefix rarely needed
      tokens.push({ type: 'ident', value: id.toLowerCase(), pos: i });
      continue;
    }

    // Two-character operators
    const two = input.slice(i, i + 2);
    if (two === '<=' || two === '>=' || two === '==' || two === '!=' || two === '&&' || two === '||') {
      tokens.push({ type: 'op', value: two, pos: i });
      i += 2;
      continue;
    }

    if ('+-*/^%<>!'.includes(ch)) {
      tokens.push({ type: 'op', value: ch, pos: i });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: ch, pos: i++ });
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ch, pos: i++ });
      continue;
    }
    if (ch === '{') {
      tokens.push({ type: 'lbrace', value: ch, pos: i++ });
      continue;
    }
    if (ch === '}') {
      tokens.push({ type: 'rbrace', value: ch, pos: i++ });
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ch, pos: i++ });
      continue;
    }
    if (ch === ';') {
      tokens.push({ type: 'semi', value: ch, pos: i++ });
      continue;
    }

    throw new Error(`Carácter no admitido "${ch}" en la posición ${i + 1}.`);
  }

  // Insert implicit multiplication tokens (e.g. 4floor(x/4), pi(x+1), 2x, )(, xsin(x))
  const out: Token[] = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const curr = tokens[idx];
    if (out.length > 0) {
      const prev = out[out.length - 1];
      const prevEndsValue =
        prev.type === 'number' ||
        prev.type === 'rparen' ||
        prev.type === 'rbrace' ||
        (prev.type === 'ident' && !KNOWN_FUNCTIONS.has(prev.value) && prev.value !== 'if' && prev.value !== 'else' && prev.value !== 'si' && prev.value !== 'sino') ||
        (prev.type === 'op' && prev.value === '!');

      const currStartsValue =
        curr.type === 'number' ||
        curr.type === 'ident' ||
        curr.type === 'lparen' ||
        curr.type === 'lbrace';

      const isIdentCall = prev.type === 'ident' && curr.type === 'lparen' && !(prev.value in CONSTANTS);
      if (prevEndsValue && currStartsValue && !isIdentCall && curr.value !== 'if' && curr.value !== 'else' && curr.value !== 'si' && curr.value !== 'sino') {
        out.push({ type: 'op', value: '*', pos: curr.pos });
      }
    }
    out.push(curr);
  }

  out.push({ type: 'eof', value: '', pos: input.length });
  return out;
}

class Parser {
  private tokens: Token[];
  private pos = 0;
  private depth = 0;
  private customFuncNames: Set<string>;

  constructor(tokens: Token[], customFuncNames: Set<string>) {
    this.tokens = tokens;
    this.customFuncNames = customFuncNames;
  }

  private peek(): Token {
    return this.tokens[this.pos] || { type: 'eof', value: '', pos: 0 };
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  private enter(): void {
    this.depth++;
    if (this.depth > MAX_DEPTH) {
      throw new Error('Demasiadas expresiones anidadas.');
    }
  }

  private exit(): void {
    this.depth--;
  }

  parse(): ASTNode {
    const node = this.parseOr();
    if (this.peek().type !== 'eof') {
      throw new Error(`Token inesperado "${this.peek().value}".`);
    }
    return node;
  }

  private parseOr(): ASTNode {
    let left = this.parseAnd();
    while (this.peek().type === 'op' && this.peek().value === '||') {
      const op = this.consume().value;
      const right = this.parseAnd();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  private parseAnd(): ASTNode {
    let left = this.parseCompare();
    while (this.peek().type === 'op' && this.peek().value === '&&') {
      const op = this.consume().value;
      const right = this.parseCompare();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  private parseCompare(): ASTNode {
    let left = this.parseAddSub();
    while (
      this.peek().type === 'op' &&
      ['<', '<=', '>', '>=', '==', '!='].includes(this.peek().value)
    ) {
      const op = this.consume().value;
      const right = this.parseAddSub();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  private parseAddSub(): ASTNode {
    let left = this.parseMulDiv();
    while (this.peek().type === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.consume().value;
      const right = this.parseMulDiv();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  private parseMulDiv(): ASTNode {
    let left = this.parseUnary();
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '*' || this.peek().value === '/' || this.peek().value === '%')
    ) {
      const op = this.consume().value;
      const right = this.parseUnary();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  private parseUnary(): ASTNode {
    if (this.peek().type === 'op' && (this.peek().value === '+' || this.peek().value === '-' || this.peek().value === '!')) {
      const op = this.consume().value;
      this.enter();
      const arg = this.parseUnary();
      this.exit();
      return { type: 'unary', op, arg };
    }
    return this.parsePower();
  }

  private parsePower(): ASTNode {
    const base = this.parsePostfix();
    if (this.peek().type === 'op' && this.peek().value === '^') {
      this.consume();
      this.enter();
      const exp = this.parseUnary();
      this.exit();
      return { type: 'binary', op: '^', left: base, right: exp };
    }
    return base;
  }

  private parsePostfix(): ASTNode {
    let node = this.parsePrimary();
    while (this.peek().type === 'op' && this.peek().value === '!') {
      this.consume();
      node = { type: 'factorial', arg: node };
    }
    return node;
  }

  private parsePrimary(): ASTNode {
    const tok = this.peek();

    if (tok.type === 'number') {
      this.consume();
      const val = Number(tok.value);
      if (!Number.isFinite(val)) throw new Error(`Número inválido "${tok.value}".`);
      return { type: 'num', value: val };
    }

    if (tok.type === 'lparen') {
      this.consume();
      this.enter();
      const inner = this.parseOr();
      this.exit();
      if (this.peek().type !== 'rparen') {
        throw new Error('Falta un paréntesis de cierre ")".');
      }
      this.consume();
      return inner;
    }

    // Piecewise block: { val1 if cond1; val2 else }
    if (tok.type === 'lbrace') {
      this.consume();
      this.enter();
      const branches: Array<{ cond: ASTNode; value: ASTNode }> = [];
      let fallback: ASTNode = { type: 'num', value: 0 };

      while (this.peek().type !== 'rbrace' && this.peek().type !== 'eof') {
        const val = this.parseOr();
        const kw = this.peek();
        if (kw.type === 'ident' && (kw.value === 'if' || kw.value === 'si')) {
          this.consume();
          const cond = this.parseOr();
          branches.push({ cond, value: val });
        } else if (kw.type === 'ident' && (kw.value === 'else' || kw.value === 'sino')) {
          this.consume();
          fallback = val;
        } else {
          fallback = val;
        }
        if (this.peek().type === 'semi' || this.peek().type === 'comma') {
          this.consume();
        }
      }
      if (this.peek().type !== 'rbrace') {
        throw new Error('Falta una llave de cierre "}".');
      }
      this.consume();
      this.exit();
      return { type: 'piecewise', branches, fallback };
    }

    if (tok.type === 'ident') {
      this.consume();
      const name = tok.value;

      if (this.peek().type === 'lparen') {
        if (!KNOWN_FUNCTIONS.has(name) && !this.customFuncNames.has(name)) {
          throw new Error(`Función desconocida "${name}".`);
        }
        this.consume();
        this.enter();
        const args: ASTNode[] = [];
        if (this.peek().type !== 'rparen') {
          args.push(this.parseOr());
          while (this.peek().type === 'comma') {
            this.consume();
            args.push(this.parseOr());
          }
        }
        if (this.peek().type !== 'rparen') {
          throw new Error(`Falta ")" al cerrar ${name}(...).`);
        }
        this.consume();
        this.exit();
        return { type: 'call', name, args };
      }

      return { type: 'var', name };
    }

    throw new Error(
      tok.type === 'eof'
        ? 'La expresión está incompleta.'
        : `Símbolo inesperado "${tok.value}".`
    );
  }
}

function factorial(n: number): number {
  if (!Number.isFinite(n) || n < 0 || n > MAX_FACTORIAL) return NaN;
  if (Math.abs(n - Math.round(n)) < 1e-9) {
    const k = Math.round(n);
    let r = 1;
    for (let i = 2; i <= k; i++) r *= i;
    return r;
  }
  // Lanczos approximation for Gamma(n+1)
  const z = n + 1;
  const p = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  let x = 0.99999999999980993;
  for (let i = 0; i < p.length; i++) x += p[i] / (z - 1 + i + 1);
  const t = z - 1 + p.length - 0.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z - 0.5) * Math.exp(-t) * x;
}

function seededRand(x: number): number {
  const s = Math.sin(x * 12.9898 + 78.233) * 43758.5453123;
  return s - Math.floor(s);
}

function mathMod(a: number, b: number): number {
  if (b === 0) return NaN;
  return ((a % b) + b) % b;
}

export interface CompiledFormula {
  ast: ASTNode;
  normalized: string;
  error?: string;
}

export function compileFormula(
  formula: string,
  customFunctions: CustomFunction[] = []
): CompiledFormula {
  const normalized = normalizeFormula(formula);
  if (!normalized) {
    return { ast: { type: 'num', value: 0 }, normalized: '', error: 'Introduce una fórmula matemática.' };
  }
  try {
    const customNames = new Set(customFunctions.map((f) => f.name.toLowerCase().trim()).filter(Boolean));
    const tokens = tokenize(normalized);
    const parser = new Parser(tokens, customNames);
    const ast = parser.parse();
    return { ast, normalized };
  } catch (err) {
    return {
      ast: { type: 'num', value: 0 },
      normalized,
      error: err instanceof Error ? err.message : 'Error de sintaxis matemática.',
    };
  }
}

export function evaluateFormula(
  compiled: CompiledFormula,
  x: number,
  variables: Record<string, number> = {},
  customFunctions: CustomFunction[] = []
): number {
  if (compiled.error) return NaN;
  let ops = 0;
  const compiledCustom = new Map<string, { arg: string; ast: ASTNode }>();
  for (const fn of customFunctions) {
    const key = fn.name.toLowerCase().trim();
    if (!key) continue;
    const cf = compileFormula(fn.body, []);
    if (!cf.error) {
      compiledCustom.set(key, { arg: fn.arg.toLowerCase().trim() || 'x', ast: cf.ast });
    }
  }

  function evalNode(node: ASTNode, env: Record<string, number>, depth: number): number {
    ops++;
    if (ops > MAX_OPS_PER_EVAL || depth > MAX_DEPTH) {
      throw new Error('Límite de cálculo excedido.');
    }

    switch (node.type) {
      case 'num':
        return node.value;
      case 'var': {
        if (node.name in env) return env[node.name];
        if (node.name in CONSTANTS) return CONSTANTS[node.name];
        if (node.name in variables) return variables[node.name];
        throw new Error(`Variable desconocida "${node.name}".`);
      }
      case 'unary': {
        const v = evalNode(node.arg, env, depth + 1);
        if (node.op === '-') return -v;
        if (node.op === '+') return +v;
        if (node.op === '!') return v === 0 ? 1 : 0;
        return v;
      }
      case 'factorial':
        return factorial(evalNode(node.arg, env, depth + 1));
      case 'binary': {
        const l = evalNode(node.left, env, depth + 1);
        const r = evalNode(node.right, env, depth + 1);
        switch (node.op) {
          case '+': return l + r;
          case '-': return l - r;
          case '*': return l * r;
          case '/': return r === 0 ? NaN : l / r;
          case '%': return mathMod(l, r);
          case '^': return Math.pow(l, r);
          case '<': return l < r ? 1 : 0;
          case '<=': return l <= r ? 1 : 0;
          case '>': return l > r ? 1 : 0;
          case '>=': return l >= r ? 1 : 0;
          case '==': return Math.abs(l - r) < 1e-9 ? 1 : 0;
          case '!=': return Math.abs(l - r) >= 1e-9 ? 1 : 0;
          case '&&': return l !== 0 && r !== 0 ? 1 : 0;
          case '||': return l !== 0 || r !== 0 ? 1 : 0;
          default: return NaN;
        }
      }
      case 'piecewise': {
        for (const b of node.branches) {
          if (evalNode(b.cond, env, depth + 1) !== 0) {
            return evalNode(b.value, env, depth + 1);
          }
        }
        return evalNode(node.fallback, env, depth + 1);
      }
      case 'call': {
        const args = node.args.map((a) => evalNode(a, env, depth + 1));
        const a = args[0] ?? 0;
        const b = args[1] ?? 0;
        const c = args[2] ?? 0;

        if (compiledCustom.has(node.name)) {
          const fn = compiledCustom.get(node.name)!;
          return evalNode(fn.ast, { ...env, [fn.arg]: a }, depth + 1);
        }

        switch (node.name) {
          case 'sin':
          case 'sen': return Math.sin(a);
          case 'cos': return Math.cos(a);
          case 'tan':
          case 'tg': return Math.tan(a);
          case 'asin':
          case 'arcsin': return Math.asin(a);
          case 'acos':
          case 'arccos': return Math.acos(a);
          case 'atan':
          case 'arctan': return Math.atan(a);
          case 'atan2': return Math.atan2(a, b);
          case 'sinh': return Math.sinh(a);
          case 'cosh': return Math.cosh(a);
          case 'tanh': return Math.tanh(a);
          case 'sqrt':
          case 'raiz': return Math.sqrt(a);
          case 'cbrt': return Math.cbrt(a);
          case 'root': return b === 0 ? NaN : a < 0 && Math.abs(b % 2) === 1 ? -Math.pow(-a, 1 / b) : Math.pow(a, 1 / b);
          case 'log': return args.length >= 2 ? Math.log(a) / Math.log(b) : Math.log10(a);
          case 'log10': return Math.log10(a);
          case 'log2': return Math.log2(a);
          case 'ln': return Math.log(a);
          case 'exp': return Math.exp(a);
          case 'floor': return Math.floor(a);
          case 'ceil': return Math.ceil(a);
          case 'round': return Math.round(a);
          case 'trunc': return Math.trunc(a);
          case 'mod': return mathMod(a, b);
          case 'abs': return Math.abs(a);
          case 'sign': return Math.sign(a);
          case 'min': return Math.min(...args);
          case 'max': return Math.max(...args);
          case 'clamp': return Math.max(b, Math.min(c, a));
          case 'pow': return Math.pow(a, b);
          case 'step': return a >= (args.length >= 2 ? b : 0) ? 1 : 0;
          case 'pulse': return mathMod(a, args.length >= 2 ? b : 1) < (args.length >= 3 ? c : 0.5) ? 1 : 0;
          case 'tri': return 2 * Math.abs(2 * (a - Math.floor(a + 0.5))) - 1;
          case 'saw': return 2 * (a - Math.floor(a + 0.5));
          case 'square': return Math.sin(a) >= 0 ? 1 : -1;
          case 'rand': return seededRand(a);
          case 'if': return a !== 0 ? b : c;
          case 'piecewise': {
            for (let i = 0; i + 1 < args.length; i += 2) {
              if (args[i] !== 0) return args[i + 1];
            }
            return args.length % 2 === 1 ? args[args.length - 1] : 0;
          }
          default:
            return NaN;
        }
      }
    }
  }

  try {
    const val = evalNode(compiled.ast, { x, t: x }, 0);
    return Number.isFinite(val) ? val : NaN;
  } catch {
    return NaN;
  }
}

export function sampleFormula(
  formula: string,
  xMin: number,
  xMax: number,
  samples: number,
  customVars: CustomVariable[] = [],
  customFunctions: CustomFunction[] = []
): MathEvalResult {
  const compiled = compileFormula(formula, customFunctions);
  if (compiled.error) {
    return { points: [], min: -1, max: 1, error: compiled.error };
  }

  const varMap: Record<string, number> = {};
  for (const v of customVars) {
    const key = v.name.toLowerCase().trim();
    if (key) varMap[key] = v.value;
  }

  const count = Math.max(16, Math.min(2000, samples));
  const points: MathSamplePoint[] = [];
  let min = Infinity;
  let max = -Infinity;
  let validCount = 0;
  let runtimeError: string | undefined;

  for (let i = 0; i < count; i++) {
    const x = xMin + (i / (count - 1)) * (xMax - xMin);
    const y = evaluateFormula(compiled, x, varMap, customFunctions);
    if (Number.isFinite(y)) {
      const clamped = Math.max(-1e6, Math.min(1e6, y));
      points.push({ x, y: clamped, valid: true });
      if (clamped < min) min = clamped;
      if (clamped > max) max = clamped;
      validCount++;
    } else {
      points.push({ x, y: 0, valid: false });
    }
  }

  if (validCount === 0) {
    runtimeError = 'La fórmula no produjo valores numéricos reales en el rango actual (revisa variables o divisiones entre cero).';
    min = -1;
    max = 1;
  } else if (Math.abs(max - min) < 1e-6) {
    min -= 1;
    max += 1;
  }

  return { points, min, max, error: runtimeError };
}

export const FORMULA_EXAMPLES = [
  {
    label: 'Armónica modular',
    formula: 'y₁ = sin(π(4floor(x/4)+mod(x,2))/4) · cos(π(4floor(x/4)+mod(x,2))/2)',
  },
  {
    label: 'Pulso rítmico',
    formula: 'step(mod(x, 2), 1) * cos(π * x) + 0.35 * sin(2 * π * x)',
  },
  {
    label: 'Arpegio por tramos',
    formula: '{ sin(2*x) if mod(x, 4) < 2; cos(3*x) if mod(x, 4) < 3; tri(x/2) else }',
  },
  {
    label: 'Decaimiento exponencial',
    formula: 'exp(-mod(x, 2) * 2.2) * sin(π * x * 1.5)',
  },
  {
    label: 'Áurea φ',
    formula: 'sin(φ * x) + 0.5 * cos(e * x / 2)',
  },
  {
    label: 'Logarítmica',
    formula: 'ln(abs(x) + 1) * sin(x * 1.4)',
  },
];
