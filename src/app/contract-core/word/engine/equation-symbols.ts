export const M_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';

/** Letters and operators written as \name in the linear input, with the character they stand for. */
export const SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ϵ', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ',
  iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ', rho: 'ρ', sigma: 'σ', tau: 'τ',
  upsilon: 'υ', phi: 'φ', varphi: 'ϕ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠',
  approx: '≈', equiv: '≡', infty: '∞', partial: '∂', nabla: '∇', to: '→', rightarrow: '→', leftarrow: '←',
  Rightarrow: '⇒', Leftarrow: '⇐', leftrightarrow: '↔', Leftrightarrow: '⇔', in: '∈', notin: '∉', ni: '∋',
  subset: '⊂', supset: '⊃', subseteq: '⊆', supseteq: '⊇', cup: '∪', cap: '∩', emptyset: '∅',
  forall: '∀', exists: '∃', neg: '¬', wedge: '∧', vee: '∨', sim: '∼', simeq: '≃', cong: '≅', propto: '∝',
  ll: '≪', gg: '≫', perp: '⊥', parallel: '∥', angle: '∠', degree: '°', prime: '′', ldots: '…', cdots: '⋯',
  vdots: '⋮', ddots: '⋱', hbar: 'ℏ', ell: 'ℓ', Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ', therefore: '∴', because: '∵',
};

export const NARY: Record<string, string> = {
  sum: '∑', prod: '∏', coprod: '∐', int: '∫', iint: '∬', iiint: '∭', oint: '∮', bigcup: '⋃', bigcap: '⋂',
};

/** Big operators whose limits sit beside them (subscript and superscript) rather than under and over. */
export const SIDE_LIMITS = new Set(['∫', '∬', '∭', '∮']);

/** Function names set upright, with a thin space before their argument. */
export const FUNCS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'coth',
  'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min', 'sup', 'inf', 'det', 'gcd', 'deg', 'arg', 'dim', 'ker', 'Pr',
]);

/** Functions whose subscript goes under the name (m:limLow). */
export const LIMIT_FUNCS = new Set(['lim', 'max', 'min', 'sup', 'inf']);

/** Accents by name, as the combining character OMML stores in m:accPr/m:chr. */
export const ACCENTS: Record<string, string> = {
  hat: '̂', widehat: '̂', check: '̌', tilde: '̃', widetilde: '̃', acute: '́',
  grave: '̀', dot: '̇', ddot: '̈', breve: '̆', bar: '̅', vec: '⃗',
};

/** Delimiters written as \name after \left and \right. */
export const DELIMS: Record<string, string> = {
  langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', vert: '|', Vert: '‖', lbrace: '{', rbrace: '}',
};

/** Matrix environments and the brackets around them. */
export const MATRICES: Record<string, [string, string] | null> = {
  matrix: null, pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'],
  cases: ['{', ''],
};

const accentNames = new Map<string, string>();
for (const [k, v] of Object.entries(ACCENTS)) if (!accentNames.has(v)) accentNames.set(v, k);
export const ACCENT_NAMES = accentNames;

export const REVERSE = new Map<string, string>([...Object.entries(SYMBOLS), ...Object.entries(NARY)].map(([k, v]) => [v, k]));
