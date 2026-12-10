% Units Simile does not define, added for every model (Robert, 2026-12-10).
% Read as a user's own Functions file (headless.pl extra_units). Simile's
% own form: baseline(Unit, Dimension), longhand(Word, Unit),
% unit_definition(Unit, Expression).
%
% From Jasper Taylor's custom_units.pl (GoMe_allin1, MIMES): an amount of
% substance (SI's mole) and money.

baseline(mol, amount).
longhand(mole, mol).

baseline('$', money).
longhand(dollar, '$').
longhand('US$', '$').
