import { OpenAPIV3 } from 'openapi-types';

type Node = OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject;
type Definitions = Record<string, Node>;
export type SchemaDocument = Node & { definitions?: Definitions; $defs?: Definitions };

function lookup(root: SchemaDocument, ref: string): Node | undefined {
  if (ref === '#') {
    return root;
  }
  if (!ref.startsWith('#/')) {
    return undefined;
  }

  let pointer: string;
  try {
    pointer = decodeURIComponent(ref.slice(2));
  } catch {
    return undefined;
  }

  let target: any = root;
  for (const token of pointer.split('/')) {
    const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (!target || typeof target !== 'object' || !Object.prototype.hasOwnProperty.call(target, key)) {
      return undefined;
    }
    target = target[key];
  }
  return target && typeof target === 'object' && !Array.isArray(target) ? target : undefined;
}

// Expand schema positions only. Examples, defaults and enum members are data.
export function resolveReferences(root: SchemaDocument): Node {
  function expand(node: Node, path: Node[]): Node | undefined {
    if ('$ref' in node) {
      const target = lookup(root, node.$ref);
      if (!target) {
        return node;
      }
      // Allow one recursive child, then propagate the cycle to the nearest
      // optional property or array that permits zero items. Siblings share no state.
      if (path.filter((parent) => parent === target).length >= 2) {
        return undefined;
      }
      return expand(target, [...path, target]);
    }

    if (node.example !== undefined || node.default !== undefined) {
      return node;
    }

    const result = { ...node };
    if (node.properties) {
      const properties: Definitions = Object.create(null);
      for (const key of Object.keys(node.properties)) {
        const value = expand(node.properties[key], path);
        if (value) {
          properties[key] = value;
        } else if (node.required && node.required.includes(key)) {
          return undefined;
        }
      }
      result.properties = properties;
    }
    if ('items' in result && result.items) {
      const items = expand(result.items, path);
      if (!items) {
        return result.minItems ? undefined : { example: [] };
      }
      result.items = items;
    }
    for (const keyword of ['allOf', 'oneOf', 'anyOf'] as const) {
      const options = node[keyword];
      if (options && options.length) {
        const branches = options.map((option) => expand(option, path)).filter((option) => option !== undefined);
        if (!branches.length || (keyword === 'allOf' && branches.length !== options.length)) {
          return undefined;
        }
        result[keyword] = branches;
      }
    }
    return result;
  }

  const resolved = expand(root, [root]);
  if (!resolved) {
    throw new TypeError('Cannot mock a required reference cycle without a terminating value');
  }
  return resolved;
}
