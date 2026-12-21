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
const FOCUSED_GLOBALS = new Set(['fit', 'ftest', 'fdescribe']);
const DISABLED_GLOBALS = new Set(['xit', 'xtest', 'xdescribe']);
const DISABLED_CHAIN_PROPERTIES = new Set(['skip', 'todo', 'fixme', 'skipIf']);
const RUNTIME_SKIP_PROPERTIES = new Set(['skip', 'fixme']);
const CONTEXT_SKIP_PROPERTIES = new Set(['skip', 'todo']);
const CONDITIONAL_ANCESTOR_TYPES = new Set(['IfStatement', 'ConditionalExpression', 'LogicalExpression']);
const SKIP_REASON_PATTERN = /skip-reason:\s*\S/;

function isFunctionNode(node) {
  return node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression';
}

function isStringLiteral(node) {
  return node.type === 'Literal' && typeof node.value === 'string';
}

function isNonEmptyStringLiteral(node) {
  return isStringLiteral(node) && node.value.length > 0;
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
  if (TEST_ROOTS.has(chain.rootName)) {
    return true;
  }
  if (!FOCUSED_GLOBALS.has(chain.rootName) && !DISABLED_GLOBALS.has(chain.rootName)) {
    return false;
  }
  return chain.properties.length === 0 || (chain.properties.length === 1 && chain.properties[0] === 'each');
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
  const lineAbove = statement.loc.start.line - 1;
  for (const comment of sourceCode.getCommentsBefore(statement)) {
    if (comment.loc.end.line === lineAbove && isOwnLineComment(sourceCode, comment) && SKIP_REASON_PATTERN.test(comment.value)) {
      return true;
    }
  }
  const statementLine = statement.loc.end.line;
  for (const comment of sourceCode.getCommentsAfter(statement)) {
    if (comment.loc.start.line === statementLine && SKIP_REASON_PATTERN.test(comment.value)) {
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

/**
 * Finds the test callback that owns `<paramName>.skip(...)` / `<paramName>.todo(...)`
 * and whether the call sits under an `if`, `?:` or `&&`/`||` inside that callback.
 */
function findContextSkipInfo(node, paramName) {
  let parent = node.parent;
  while (parent) {
    if (isFunctionNode(parent) && parent.parent && parent.parent.type === 'CallExpression' && parent.parent.arguments.includes(parent)) {
      const testCall = parent.parent;
      const chain = parseCalleeChain(testCall.callee);
      const firstParameter = parent.params[0];
      if (chain && isTestRoot(chain.rootName) && firstParameter && firstParameter.type === 'Identifier' && firstParameter.name === paramName) {
        return { conditional: hasConditionalAncestorBeforeFunction(node) };
      }
    }
    parent = parent.parent;
  }
  return null;
}

function isDeclarationWithoutBody(node, chain) {
  if (chain.rootName !== 'test' && chain.rootName !== 'it') {
    return false;
  }
  const [title, ...rest] = node.arguments;
  if (!title || !isTitleLiteral(title)) {
    return false;
  }
  return rest.every((argument) => argument.type === 'ObjectExpression');
}

function isDeclarationCall(node) {
  const firstArgument = node.arguments[0];
  return Boolean(firstArgument && isTitleLiteral(firstArgument));
}

function isUnconditionalRuntimeSkipArgument(argument) {
  return isStringLiteral(argument) || isBooleanTrueLiteral(argument);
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
    const isRuntimeSkip = disabledProperty === lastProperty && RUNTIME_SKIP_PROPERTIES.has(disabledProperty) && !isDeclarationCall(node);
    if (isRuntimeSkip) {
      const hasConditionArgument = node.arguments.some((argument) => !isUnconditionalRuntimeSkipArgument(argument));
      const isConditional = hasConditionArgument || hasConditionalAncestorBeforeFunction(node);
      if (isConditional && allowConditionalSkip) {
        return null;
      }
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
function collectOptionsFindings(node, chainName, sourceCode, ignoreReasons) {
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
        if (isLiteralFalse(property.value) || (!ignoreReasons && isNonEmptyStringLiteral(property.value))) {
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
      for (const optionFinding of collectOptionsFindings(node, formatChain(chain), sourceCode, ignoreReasons)) {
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
      if (contextSkipInfo.conditional && allowConditionalSkip) {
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
