// @ts-check

/**
 * @typedef {'FOCUSED' | 'DISABLED'} FindingKind
 */

/**
 * @typedef {Object} Finding
 * @property {FindingKind} kind
 * @property {any} node
 * @property {string} form
 */

/** @type {Readonly<Record<'FOCUSED' | 'DISABLED', FindingKind>>} */
const FindingKind = Object.freeze({
  FOCUSED: 'FOCUSED',
  DISABLED: 'DISABLED',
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

function hasSkipReasonComment(context, statement) {
  const sourceCode = context.sourceCode;
  const statementStartLine = statement.loc.start.line;
  const statementEndLine = statement.loc.end.line;
  const statementRange = statement.range;
  const statementParent = statement.parent;
  const exportStartLine =
    statementParent && (statementParent.type === 'ExportNamedDeclaration' || statementParent.type === 'ExportDefaultDeclaration')
      ? statementParent.loc.start.line
      : null;

  for (const comment of sourceCode.getAllComments()) {
    if (!SKIP_REASON_PATTERN.test(comment.value)) {
      continue;
    }
    const commentStartLine = comment.loc.start.line;
    const commentEndLine = comment.loc.end.line;
    const commentRange = comment.range;
    if (commentEndLine === statementStartLine - 1 && isOwnLineComment(sourceCode, comment)) {
      return true;
    }
    if (exportStartLine !== null && commentEndLine === exportStartLine - 1 && isOwnLineComment(sourceCode, comment)) {
      return true;
    }
    if (commentStartLine === statementStartLine && commentRange[0] >= statementRange[0] && commentRange[1] <= statementRange[1]) {
      return true;
    }
    if (
      commentStartLine === statementEndLine &&
      commentRange[0] >= statementRange[1] &&
      sourceCode.text.slice(statementRange[1], commentRange[0]).trim() === ''
    ) {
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

function isTestCallback(fn, paramName) {
  if (!fn.parent || fn.parent.type !== 'CallExpression' || !fn.parent.arguments.includes(fn)) {
    return false;
  }
  const chain = parseCalleeChain(fn.parent.callee);
  const firstParameter = fn.params[0];
  return Boolean(chain && isTestCallChain(chain) && firstParameter && firstParameter.type === 'Identifier' && firstParameter.name === paramName);
}

/**
 * Finds the test callback that owns `<paramName>.skip(...)` / `<paramName>.todo(...)`.
 * The walk stops at the first function that binds the parameter name: a shadowing
 * callback is not the test callback.
 */
function findContextSkipInfo(node, paramName) {
  let parent = node.parent;
  while (parent) {
    if (isFunctionNode(parent) && functionBindsParameter(parent, paramName)) {
      return isTestCallback(parent, paramName) ? { testFunction: parent } : null;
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
 * @returns {Finding | null}
 */
function classifyChainCall(node, chain, allowConditionalSkip) {
  const chainName = formatChain(chain);

  if (FOCUSED_GLOBALS.has(chain.rootName) || chain.properties.includes('only')) {
    return { kind: FindingKind.FOCUSED, node, form: chainName };
  }
  if (DISABLED_GLOBALS.has(chain.rootName)) {
    return { kind: FindingKind.DISABLED, node, form: chainName };
  }

  const disabledProperty = chain.properties.find((name) => DISABLED_CHAIN_PROPERTIES.has(name));
  if (disabledProperty) {
    const lastProperty = chain.properties[chain.properties.length - 1];
    const isRuntimeSkip = disabledProperty === lastProperty && RUNTIME_SKIP_PROPERTIES.has(disabledProperty) && !isDeclarationCall(node, chain);
    if (isRuntimeSkip && isRuntimeSkipConditional(node) && allowConditionalSkip) {
      return null;
    }
    return { kind: FindingKind.DISABLED, node, form: chainName };
  }

  if (isDeclarationWithoutBody(node, chain)) {
    return { kind: FindingKind.DISABLED, node, form: chainName };
  }
  return null;
}

/**
 * @returns {Finding[]}
 */
function collectOptionsFindings(node, chainName, sourceCode, ignoreReasons, allowConditionalSkip) {
  const findings = [];
  for (const argument of node.arguments) {
    if (argument.type !== 'ObjectExpression') {
      continue;
    }
    for (const property of argument.properties) {
      const keyName = getPropertyKeyName(property);
      if (keyName === 'only') {
        if (!isLiteralFalse(property.value)) {
          findings.push({ kind: FindingKind.FOCUSED, node: property, form: `${chainName}({ ${keyName}: ${sourceCode.getText(property.value)} })` });
        }
      } else if (keyName === 'skip' || keyName === 'todo') {
        const isReasonValue = isNonEmptyStringLiteral(property.value) || isNonEmptyTemplateLiteral(property.value);
        if (isLiteralFalse(property.value) || (!ignoreReasons && isReasonValue)) {
          continue;
        }
        if (!isLiteralNode(property.value) && allowConditionalSkip) {
          continue;
        }
        findings.push({ kind: FindingKind.DISABLED, node: property, form: `${chainName}({ ${keyName}: ${sourceCode.getText(property.value)} })` });
      }
    }
  }
  return findings;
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
    const allowConditionalSkip = context.options[0]?.allowConditionalSkip ?? true;
    const ignoreReasons = context.options[0]?.ignoreReasons ?? false;
    const sourceCode = context.sourceCode;

    function reportFinding(finding, statement) {
      if (finding.kind === FindingKind.DISABLED && !ignoreReasons && hasSkipReasonComment(context, statement)) {
        return;
      }
      context.report({
        node: finding.node,
        messageId: finding.kind === FindingKind.FOCUSED ? 'focused' : 'disabled',
        data: { form: finding.form },
      });
    }

    function checkTestCall(node, chain) {
      const statement = findContainingStatement(node);
      const chainFinding = classifyChainCall(node, chain, allowConditionalSkip);
      if (chainFinding) {
        reportFinding(chainFinding, statement);
      }
      for (const optionFinding of collectOptionsFindings(node, formatChain(chain), sourceCode, ignoreReasons, allowConditionalSkip)) {
        reportFinding(optionFinding, statement);
      }
    }

    function checkContextSkipCall(node) {
      const callee = node.callee;
      if (callee.type !== 'MemberExpression') {
        return;
      }
      const parameter = callee.object;
      if (parameter.type !== 'Identifier') {
        return;
      }
      const propertyName = getMemberPropertyName(callee);
      if (!CONTEXT_SKIP_PROPERTIES.has(propertyName)) {
        return;
      }
      const contextSkipInfo = findContextSkipInfo(node, parameter.name);
      if (!contextSkipInfo) {
        return;
      }
      if (isRuntimeSkipConditional(node) && allowConditionalSkip) {
        return;
      }
      reportFinding({ kind: FindingKind.DISABLED, node, form: `${parameter.name}.${propertyName}` }, findContainingStatement(node));
    }

    return {
      CallExpression(node) {
        if (isIntermediateCall(node)) {
          return;
        }
        const chain = parseCalleeChain(node.callee);
        if (chain && isTestCallChain(chain)) {
          checkTestCall(node, chain);
          return;
        }
        checkContextSkipCall(node);
      },
    };
  },
};
