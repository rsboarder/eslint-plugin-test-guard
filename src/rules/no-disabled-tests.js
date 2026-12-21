// @ts-check

/**
 * @typedef {'FOCUSED' | 'DISABLED'} FindingKind
 */

/**
 * @typedef {Object} Finding
 * @property {FindingKind} kind
 * @property {any} node
 * @property {string} form
 * @property {Excuse} excuse
 */

/**
 * What the code itself says about a DISABLED finding, before options and comments
 * are applied: nothing, a runtime condition, or an inline reason string.
 * @typedef {'none' | 'conditional' | 'inlineReason'} Excuse
 */

/** @type {Readonly<Record<'FOCUSED' | 'DISABLED', FindingKind>>} */
const FindingKind = Object.freeze({
  FOCUSED: 'FOCUSED',
  DISABLED: 'DISABLED',
});

/** @type {Readonly<Record<'NONE' | 'CONDITIONAL' | 'INLINE_REASON', Excuse>>} */
const Excuse = Object.freeze({
  NONE: 'none',
  CONDITIONAL: 'conditional',
  INLINE_REASON: 'inlineReason',
});

/** @type {Readonly<Record<FindingKind, string>>} */
export const MESSAGE_ID_BY_KIND = Object.freeze({
  [FindingKind.FOCUSED]: 'focused',
  [FindingKind.DISABLED]: 'disabled',
});

const TEST_ROOTS = new Set(['test', 'it', 'describe', 'suite', 'context']);
const TEST_MODIFIERS = new Set([
  'only',
  'skip',
  'todo',
  'fixme',
  'skipIf',
  'runIf',
  'each',
  'concurrent',
  'serial',
  'parallel',
  'sequential',
  'shuffle',
  'describe',
  'fails',
  'failing',
  'step',
  'fail',
  'for',
]);
const FOCUSED_GLOBALS = new Set(['fit', 'ftest', 'fdescribe']);
const DISABLED_GLOBALS = new Set(['xit', 'xtest', 'xdescribe']);
const DISABLED_CHAIN_PROPERTIES = new Set(['skip', 'todo', 'fixme', 'skipIf']);
const RUNTIME_SKIP_PROPERTIES = new Set(['skip', 'fixme']);
const CONTEXT_SKIP_PROPERTIES = new Set(['skip', 'todo']);
const CONDITIONAL_ANCESTOR_TYPES = new Set(['IfStatement', 'ConditionalExpression', 'LogicalExpression', 'SwitchCase']);
const SKIP_REASON_PATTERN = /skip-reason:\s*\S/;

function isFunctionNode(node) {
  return node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression' || node.type === 'FunctionDeclaration';
}

function isStringLiteral(node) {
  return node.type === 'Literal' && typeof node.value === 'string';
}

function isNonEmptyStringLiteral(node) {
  return isStringLiteral(node) && node.value.length > 0;
}

function isNonEmptyTemplateLiteral(node) {
  if (node.type !== 'TemplateLiteral') {
    return false;
  }
  return node.expressions.length > 0 || node.quasis.some((quasi) => quasi.value.cooked.length > 0);
}

function isLiteralFalse(node) {
  return node.type === 'Literal' && node.value === false;
}

function isBooleanTrueLiteral(node) {
  return node.type === 'Literal' && node.value === true;
}

function isTitleLiteral(node) {
  return isStringLiteral(node) || node.type === 'TemplateLiteral';
}

function isTestRoot(name) {
  return TEST_ROOTS.has(name) || FOCUSED_GLOBALS.has(name) || DISABLED_GLOBALS.has(name);
}

function isTestCallChain(chain) {
  if (!isTestRoot(chain.rootName)) {
    return false;
  }
  // Playwright's runtime skip through TestInfo: test.info().skip() / test.info().fixme().
  // Other TestInfo calls (test.info().attach(...)) are not test calls.
  if (chain.properties[0] === 'info') {
    if (chain.rootName !== 'test') {
      return false;
    }
    return chain.properties.length === 2 && RUNTIME_SKIP_PROPERTIES.has(chain.properties[1]);
  }
  return chain.properties.every((name) => TEST_MODIFIERS.has(name));
}

function getMemberPropertyName(member) {
  if (!member.computed && member.property.type === 'Identifier') {
    return member.property.name;
  }
  if (member.computed && isStringLiteral(member.property)) {
    return member.property.value;
  }
  return null;
}

function getPropertyKeyName(property) {
  if (property.type !== 'Property' || property.computed) {
    return null;
  }
  if (property.key.type === 'Identifier') {
    return property.key.name;
  }
  if (isStringLiteral(property.key)) {
    return property.key.value;
  }
  return null;
}

/**
 * Resolves `test.describe.only`, `it.skip.each([...])` and `test.skipIf(cond)`
 * to the root identifier and the member properties along the chain.
 */
function parseCalleeChain(node) {
  if (node.type === 'Identifier') {
    return { rootName: node.name, properties: [] };
  }
  if (node.type === 'MemberExpression') {
    const base = parseCalleeChain(node.object);
    const propertyName = getMemberPropertyName(node);
    if (!base || propertyName === null) {
      return null;
    }
    return { rootName: base.rootName, properties: [...base.properties, propertyName] };
  }
  if (node.type === 'CallExpression') {
    return parseCalleeChain(node.callee);
  }
  if (node.type === 'TaggedTemplateExpression') {
    // it.only.each`table`('title', fn)
    return parseCalleeChain(node.tag);
  }
  return null;
}

function formatChain(chain) {
  return [chain.rootName, ...chain.properties].join('.');
}

/**
 * True for an inner call of a chain such as `it.skip.each([...])` or
 * `test.skipIf(cond)` when the result is called again.
 */
function isIntermediateCall(node) {
  let current = node;
  let parent = node.parent;
  while (parent && parent.type === 'MemberExpression' && parent.object === current) {
    current = parent;
    parent = parent.parent;
  }
  return Boolean(parent && parent.type === 'CallExpression' && parent.callee === current);
}

function isStatementNode(node) {
  if (node.type === 'BlockStatement') {
    return false;
  }
  return node.type.endsWith('Statement') || node.type === 'VariableDeclaration';
}

function findContainingStatement(node) {
  let current = node.parent;
  while (current) {
    if (isStatementNode(current)) {
      return current;
    }
    current = current.parent;
  }
  return node;
}

function isOwnLineComment(sourceCode, comment) {
  const lineText = sourceCode.lines[comment.loc.start.line - 1];
  return lineText.slice(0, comment.loc.start.column).trim() === '';
}

function addCommentToLine(commentsByLine, line, comment) {
  const comments = commentsByLine.get(line);
  if (comments) {
    comments.push(comment);
  } else {
    commentsByLine.set(line, [comment]);
  }
}

/**
 * Indexes the `// skip-reason:` comments by the lines they start and end on,
 * so a finding looks up candidates without scanning every comment.
 */
function indexSkipReasonComments(sourceCode) {
  const byStartLine = new Map();
  const byEndLine = new Map();
  for (const comment of sourceCode.getAllComments()) {
    if (!SKIP_REASON_PATTERN.test(comment.value)) {
      continue;
    }
    addCommentToLine(byStartLine, comment.loc.start.line, comment);
    addCommentToLine(byEndLine, comment.loc.end.line, comment);
  }
  return { byStartLine, byEndLine };
}

function hasSkipReasonComment(statement, sourceCode, skipReasonComments) {
  const statementStartLine = statement.loc.start.line;
  const statementEndLine = statement.loc.end.line;
  const statementRange = statement.range;
  const statementParent = statement.parent;
  const exportStartLine =
    statementParent && (statementParent.type === 'ExportNamedDeclaration' || statementParent.type === 'ExportDefaultDeclaration')
      ? statementParent.loc.start.line
      : null;

  for (const comment of skipReasonComments.byEndLine.get(statementStartLine - 1) ?? []) {
    if (isOwnLineComment(sourceCode, comment)) {
      return true;
    }
  }
  if (exportStartLine !== null) {
    for (const comment of skipReasonComments.byEndLine.get(exportStartLine - 1) ?? []) {
      if (isOwnLineComment(sourceCode, comment)) {
        return true;
      }
    }
  }
  for (const comment of skipReasonComments.byStartLine.get(statementStartLine) ?? []) {
    if (comment.range[0] >= statementRange[0] && comment.range[1] <= statementRange[1]) {
      return true;
    }
  }
  for (const comment of skipReasonComments.byStartLine.get(statementEndLine) ?? []) {
    if (comment.range[0] >= statementRange[1] && sourceCode.text.slice(statementRange[1], comment.range[0]).trim() === '') {
      return true;
    }
  }
  return false;
}

/**
 * True when the call sits under an `if`, `?:` or `&&`/`||` before the nearest enclosing function.
 */
function hasConditionalAncestorBeforeFunction(node) {
  let parent = node.parent;
  while (parent && !isFunctionNode(parent)) {
    if (CONDITIONAL_ANCESTOR_TYPES.has(parent.type)) {
      return true;
    }
    parent = parent.parent;
  }
  return false;
}

function patternBindsName(pattern, name) {
  if (!pattern) {
    return false;
  }
  if (pattern.type === 'Identifier') {
    return pattern.name === name;
  }
  if (pattern.type === 'ObjectPattern') {
    return pattern.properties.some((property) => patternBindsName(property.type === 'RestElement' ? property.argument : property.value, name));
  }
  if (pattern.type === 'ArrayPattern') {
    return pattern.elements.some((element) => patternBindsName(element, name));
  }
  if (pattern.type === 'AssignmentPattern') {
    return patternBindsName(pattern.left, name);
  }
  if (pattern.type === 'RestElement') {
    return patternBindsName(pattern.argument, name);
  }
  return false;
}

function functionBindsParameter(fn, name) {
  return fn.params.some((parameter) => patternBindsName(parameter, name));
}

/**
 * Describes `<p>.<property>(...)` when the callee is a member call on an identifier.
 */
function getContextMemberCall(node) {
  const callee = node.callee;
  if (callee.type !== 'MemberExpression') {
    return null;
  }
  const parameter = callee.object;
  if (parameter.type !== 'Identifier') {
    return null;
  }
  const propertyName = getMemberPropertyName(callee);
  if (propertyName === null) {
    return null;
  }
  return { parameterName: parameter.name, propertyName };
}

/**
 * True when the call declares a test: a known test chain, or a `node:test` subtest
 * `<p>.test(...)` on a test-callback parameter.
 */
function isTestDeclarationCall(callNode, fn) {
  if (!callNode.arguments.includes(fn)) {
    return false;
  }
  const chain = parseCalleeChain(callNode.callee);
  if (chain && isTestCallChain(chain)) {
    return true;
  }
  const contextCall = getContextMemberCall(callNode);
  if (!contextCall || contextCall.propertyName !== 'test') {
    return false;
  }
  return findOwningTestCallback(callNode, contextCall.parameterName) !== null;
}

function isTestCallback(fn, paramName) {
  if (!fn.parent || fn.parent.type !== 'CallExpression') {
    return false;
  }
  const firstParameter = fn.params[0];
  if (!firstParameter || firstParameter.type !== 'Identifier' || firstParameter.name !== paramName) {
    return false;
  }
  return isTestDeclarationCall(fn.parent, fn);
}

/**
 * Finds the test callback that owns `<paramName>.skip(...)`, `<paramName>.todo(...)`
 * or `<paramName>.test(...)`.
 * The walk stops at the first function that binds the parameter name: a shadowing
 * callback is not the test callback.
 */
function findOwningTestCallback(node, paramName) {
  let parent = node.parent;
  while (parent) {
    if (isFunctionNode(parent) && functionBindsParameter(parent, paramName)) {
      return isTestCallback(parent, paramName) ? parent : null;
    }
    parent = parent.parent;
  }
  return null;
}

function isDeclarationWithoutBody(node, chain) {
  if (chain.rootName !== 'test' && chain.rootName !== 'it') {
    return false;
  }
  if (chain.properties.includes('step')) {
    return false;
  }
  const [title, ...rest] = node.arguments;
  if (!title || !isTitleLiteral(title)) {
    return false;
  }
  return rest.every((argument) => argument.type === 'ObjectExpression');
}

function chainContainsDescribe(chain) {
  return chain.rootName === 'describe' || chain.properties.includes('describe');
}

function isDeclarationCall(node, chain) {
  const [firstArgument, secondArgument] = node.arguments;
  if (firstArgument && isTitleLiteral(firstArgument)) {
    return true;
  }
  if (chainContainsDescribe(chain) && firstArgument && isFunctionNode(firstArgument)) {
    return true;
  }
  return Boolean(secondArgument && isFunctionNode(secondArgument));
}

function isUnconditionalRuntimeSkipArgument(argument) {
  return isTitleLiteral(argument) || isBooleanTrueLiteral(argument);
}

function isRuntimeSkipConditional(node) {
  const hasConditionArgument = node.arguments.some((argument) => !isUnconditionalRuntimeSkipArgument(argument));
  return hasConditionArgument || hasConditionalAncestorBeforeFunction(node);
}

function isLiteralNode(node) {
  return node.type === 'Literal' || node.type === 'TemplateLiteral';
}

/**
 * @param {FindingKind} kind
 * @param {any} node
 * @param {string} form
 * @param {Excuse} [excuse]
 * @returns {Finding}
 */
function createFinding(kind, node, form, excuse = Excuse.NONE) {
  return { kind, node, form, excuse };
}

/**
 * `{ skip: 'why' }` carries an inline reason, `{ skip: isCI }` a runtime condition,
 * `{ skip: true }` neither.
 * @returns {Excuse}
 */
function classifyOptionValueExcuse(value) {
  if (isNonEmptyStringLiteral(value) || isNonEmptyTemplateLiteral(value)) {
    return Excuse.INLINE_REASON;
  }
  return isLiteralNode(value) ? Excuse.NONE : Excuse.CONDITIONAL;
}

/**
 * @returns {Finding[]}
 */
function classifyChainCall(node, chain) {
  const chainName = formatChain(chain);

  if (FOCUSED_GLOBALS.has(chain.rootName) || chain.properties.includes('only')) {
    return [createFinding(FindingKind.FOCUSED, node, chainName)];
  }
  if (DISABLED_GLOBALS.has(chain.rootName)) {
    return [createFinding(FindingKind.DISABLED, node, chainName)];
  }

  const disabledProperty = chain.properties.find((name) => DISABLED_CHAIN_PROPERTIES.has(name));
  if (disabledProperty) {
    const lastProperty = chain.properties[chain.properties.length - 1];
    const isRuntimeSkip = disabledProperty === lastProperty && RUNTIME_SKIP_PROPERTIES.has(disabledProperty) && !isDeclarationCall(node, chain);
    const excuse = isRuntimeSkip && isRuntimeSkipConditional(node) ? Excuse.CONDITIONAL : Excuse.NONE;
    return [createFinding(FindingKind.DISABLED, node, chainName, excuse)];
  }

  if (isDeclarationWithoutBody(node, chain)) {
    return [createFinding(FindingKind.DISABLED, node, chainName)];
  }
  return [];
}

/**
 * @returns {Finding[]}
 */
function collectOptionsFindings(node, chainName, sourceCode) {
  const findings = [];
  for (const argument of node.arguments) {
    if (argument.type !== 'ObjectExpression') {
      continue;
    }
    for (const property of argument.properties) {
      const keyName = getPropertyKeyName(property);
      if (keyName === 'only') {
        if (!isLiteralFalse(property.value)) {
          findings.push(createFinding(FindingKind.FOCUSED, property, `${chainName}({ ${keyName}: ${sourceCode.getText(property.value)} })`));
        }
      } else if (keyName === 'skip' || keyName === 'todo') {
        if (isLiteralFalse(property.value)) {
          continue;
        }
        findings.push(
          createFinding(
            FindingKind.DISABLED,
            property,
            `${chainName}({ ${keyName}: ${sourceCode.getText(property.value)} })`,
            classifyOptionValueExcuse(property.value),
          ),
        );
      }
    }
  }
  return findings;
}

/**
 * Findings for calls on a test-callback parameter: `<p>.skip(...)` / `<p>.todo(...)`
 * and the options of a `node:test` subtest declaration `<p>.test(title, options, fn)`.
 *
 * @returns {Finding[]}
 */
function collectContextFindings(node, sourceCode) {
  const contextCall = getContextMemberCall(node);
  if (!contextCall) {
    return [];
  }
  const { parameterName, propertyName } = contextCall;
  const isSubtest = propertyName === 'test';
  if (!isSubtest && !CONTEXT_SKIP_PROPERTIES.has(propertyName)) {
    return [];
  }
  if (!findOwningTestCallback(node, parameterName)) {
    return [];
  }
  if (isSubtest) {
    return collectOptionsFindings(node, `${parameterName}.test`, sourceCode);
  }
  return [
    createFinding(
      FindingKind.DISABLED,
      node,
      `${parameterName}.${propertyName}`,
      isRuntimeSkipConditional(node) ? Excuse.CONDITIONAL : Excuse.NONE,
    ),
  ];
}

/**
 * The single excuse policy for a finding. FOCUSED is never excused; DISABLED is
 * excused by a conditional skip, an inline reason, or a `// skip-reason:` comment,
 * depending on the options. The comment is looked up only when the earlier excuses
 * did not already apply.
 *
 * @param {Finding} finding
 * @param {{ allowConditionalSkip: boolean, ignoreReasons: boolean }} options
 * @param {() => boolean} hasCommentReason
 * @returns {boolean}
 */
function isExcused(finding, { allowConditionalSkip, ignoreReasons }, hasCommentReason) {
  if (finding.kind === FindingKind.FOCUSED) {
    return false;
  }
  if (finding.excuse === Excuse.CONDITIONAL && allowConditionalSkip) {
    return true;
  }
  if (finding.excuse === Excuse.INLINE_REASON && !ignoreReasons) {
    return true;
  }
  return !ignoreReasons && hasCommentReason();
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: {
      description: 'Report focused tests and disabled tests without a reason comment.',
    },
    schema: [
      {
        type: 'object',
        properties: {
          allowConditionalSkip: { type: 'boolean' },
          ignoreReasons: { type: 'boolean' },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      focused: 'Focused test ({{form}}): other tests in this file will not run. Remove the focus.',
      disabled: 'Disabled test ({{form}}) without a reason. Re-enable it, or add a comment "// skip-reason: <why>" on the line above.',
    },
  },

  create(context) {
    const options = {
      allowConditionalSkip: context.options[0]?.allowConditionalSkip ?? true,
      ignoreReasons: context.options[0]?.ignoreReasons ?? false,
    };
    const sourceCode = context.sourceCode;
    let skipReasonComments = null;

    function hasCommentReason(statement) {
      skipReasonComments ??= indexSkipReasonComments(sourceCode);
      return hasSkipReasonComment(statement, sourceCode, skipReasonComments);
    }

    function reportFindings(node, findings) {
      const statement = findContainingStatement(node);
      for (const finding of findings) {
        if (isExcused(finding, options, () => hasCommentReason(statement))) {
          continue;
        }
        context.report({
          node: finding.node,
          messageId: MESSAGE_ID_BY_KIND[finding.kind],
          data: { form: finding.form },
        });
      }
    }

    return {
      CallExpression(node) {
        if (isIntermediateCall(node)) {
          return;
        }
        const chain = parseCalleeChain(node.callee);
        if (chain && isTestCallChain(chain)) {
          reportFindings(node, [
            ...classifyChainCall(node, chain),
            ...collectOptionsFindings(node, formatChain(chain), sourceCode),
          ]);
          return;
        }
        reportFindings(node, collectContextFindings(node, sourceCode));
      },
    };
  },
};
