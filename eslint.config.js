// ESLint runs one local rule that oxlint cannot express. oxlint stays the main linter;
// this config parses src/**/*.tsx with the typescript-eslint parser and enables nothing else.
import tsParser from '@typescript-eslint/parser'

const unkeyedConditionalFormMessage =
  'Conditional <form> branches must carry distinct `key` props (e.g. key="login" / key="signup") so React never recycles <input> DOM nodes across forms and breaks browser/password-manager autofill.'

function extractStaticKeyValue(attr) {
  const value = attr?.value
  if (!value) return null
  if (value.type === 'Literal') return String(value.value)
  if (value.type === 'JSXExpressionContainer') {
    const expr = value.expression
    if (expr?.type === 'Literal') return String(expr.value)
    if (
      expr?.type === 'TemplateLiteral' &&
      expr.expressions.length === 0 &&
      expr.quasis.length === 1
    ) {
      return expr.quasis[0].value.cooked ?? expr.quasis[0].value.raw
    }
  }
  return null
}

function collectConditionalFormBranches(node, forms) {
  if (!node) return
  if (node.type === 'ConditionalExpression') {
    collectConditionalFormBranches(node.consequent, forms)
    collectConditionalFormBranches(node.alternate, forms)
    return
  }
  if (
    node.type === 'JSXElement' &&
    node.openingElement?.name?.type === 'JSXIdentifier' &&
    node.openingElement.name.name === 'form'
  ) {
    forms.push(node)
  }
}

const keyedConditionalFormsRule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Require distinct key props on conditional <form> branches to prevent React input DOM-node reuse across forms',
    },
    schema: [],
  },
  create(context) {
    return {
      ConditionalExpression(node) {
        if (node.parent?.type === 'ConditionalExpression') return
        const forms = []
        collectConditionalFormBranches(node, forms)
        if (forms.length < 2) return

        const seenKeys = new Set()
        for (const form of forms) {
          const keyAttr = form.openingElement.attributes.find(
            (attr) =>
              attr.type === 'JSXAttribute' &&
              attr.name?.type === 'JSXIdentifier' &&
              attr.name.name === 'key',
          )
          if (!keyAttr) {
            context.report({ node: form.openingElement, message: unkeyedConditionalFormMessage })
            continue
          }
          const staticKey = extractStaticKeyValue(keyAttr)
          if (staticKey !== null) {
            if (seenKeys.has(staticKey)) {
              context.report({
                node: keyAttr,
                message: `Duplicate \`key="${staticKey}"\` across conditional <form> branches. ${unkeyedConditionalFormMessage}`,
              })
            } else {
              seenKeys.add(staticKey)
            }
          }
        }
      },
    }
  },
}

export default [
  { ignores: ['dist', 'node_modules'] },
  {
    files: ['src/**/*.tsx'],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: {
      local: { rules: { 'keyed-conditional-forms': keyedConditionalFormsRule } },
    },
    rules: {
      'local/keyed-conditional-forms': 'error',
    },
  },
  {
    files: ['**/__tests__/**', '**/*.test.{ts,tsx}', 'src/test/**'],
    rules: {
      'local/keyed-conditional-forms': 'off',
    },
  },
]
