import { NARY, SYMBOLS } from '../../../../engine/equation-symbols';
import { EquationPaletteGroup } from '../enums/equation-palette-group.enum';
import { EquationPaletteItem } from '../models/equation-dialog.model';

export const EQUATION_GROUP_KEYS: Record<EquationPaletteGroup, string> = {
  [EquationPaletteGroup.Structures]: 'WORD_EDITOR_EQUATION_GROUP_STRUCTURES',
  [EquationPaletteGroup.Greek]: 'WORD_EDITOR_EQUATION_GROUP_GREEK',
  [EquationPaletteGroup.Operators]: 'WORD_EDITOR_EQUATION_GROUP_OPERATORS',
  [EquationPaletteGroup.Relations]: 'WORD_EDITOR_EQUATION_GROUP_RELATIONS',
};

const symbol = (name: string): EquationPaletteItem => ({ show: SYMBOLS[name] ?? NARY[name], insert: `\\${name} ` });

export const EQUATION_PALETTE: Record<EquationPaletteGroup, EquationPaletteItem[]> = {
  [EquationPaletteGroup.Structures]: [
    { show: 'a⁄b', insert: '\\frac{}{}', caret: 6, key: 'WORD_EDITOR_EQUATION_FRACTION' },
    { show: 'xⁿ', insert: '^{}', caret: 2, key: 'WORD_EDITOR_EQUATION_SUPERSCRIPT' },
    { show: 'xₙ', insert: '_{}', caret: 2, key: 'WORD_EDITOR_EQUATION_SUBSCRIPT' },
    { show: '√x', insert: '\\sqrt{}', caret: 6, key: 'WORD_EDITOR_EQUATION_ROOT' },
    { show: 'ⁿ√x', insert: '\\sqrt[]{}', caret: 6, key: 'WORD_EDITOR_EQUATION_NTH_ROOT' },
    { show: '∑', insert: '\\sum_{}^{} ', caret: 6, key: 'WORD_EDITOR_EQUATION_SUM' },
    { show: '∫', insert: '\\int_{}^{} ', caret: 6, key: 'WORD_EDITOR_EQUATION_INTEGRAL' },
    { show: 'lim', insert: '\\lim_{} ', caret: 6, key: 'WORD_EDITOR_EQUATION_LIMIT' },
    { show: '( )', insert: '\\left( \\right)', caret: 7, key: 'WORD_EDITOR_EQUATION_BRACKETS' },
    { show: '[⋮]', insert: '\\begin{pmatrix} & \\\\ & \\end{pmatrix}', caret: 15, key: 'WORD_EDITOR_EQUATION_MATRIX' },
    { show: 'x̂', insert: '\\hat{}', caret: 5, key: 'WORD_EDITOR_EQUATION_ACCENT' },
    { show: 'abc', insert: '\\text{}', caret: 6, key: 'WORD_EDITOR_EQUATION_TEXT' },
  ],
  [EquationPaletteGroup.Greek]: [
    'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'pi',
    'rho', 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi', 'omega', 'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma',
    'Phi', 'Psi', 'Omega',
  ].map(symbol),
  [EquationPaletteGroup.Operators]: [
    'pm', 'mp', 'times', 'div', 'cdot', 'sum', 'prod', 'int', 'iint', 'oint', 'partial', 'nabla', 'infty', 'cup', 'cap',
    'wedge', 'vee', 'neg', 'forall', 'exists', 'emptyset', 'angle', 'degree', 'prime', 'cdots', 'ldots', 'hbar',
  ].map(symbol),
  [EquationPaletteGroup.Relations]: [
    'leq', 'geq', 'neq', 'approx', 'equiv', 'sim', 'simeq', 'cong', 'propto', 'll', 'gg', 'in', 'notin', 'subset', 'supset',
    'subseteq', 'supseteq', 'perp', 'parallel', 'rightarrow', 'leftarrow', 'leftrightarrow', 'Rightarrow', 'Leftarrow',
    'Leftrightarrow', 'therefore', 'because',
  ].map(symbol),
};
