import _ from 'lodash';
import { OpenAPIV3 } from 'openapi-types';

type Node = OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject;
type Definitions = Record<string, Node>;
export type SchemaDocument = Node & { definitions?: Definitions; $defs?: Definitions };

interface Part {
  node: Node;
  path: Node[];
}

function lookup(root: SchemaDocument, ref: string): Node | undefined {
  if (ref === '#') {
    return root;
  }
  if (!ref.startsWith('#')) {
    return undefined;
  }

  let pointer: string;
  try {
    pointer = decodeURIComponent(ref.slice(1));
  } catch {
    return undefined;
  }

  if (!pointer.startsWith('/')) {
    return undefined;
  }

  let target: any = root;
  for (const token of pointer.slice(1).split('/')) {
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
  function choices(options: Node[], path: Node[], includeAll: boolean): Node[] {
    // Cache even failed references, but only among alternatives on this path.
    const references = new Map<string, Node | undefined>();
    const branches: Node[] = [];
    for (const option of options) {
      let branch: Node | undefined;
      if ('$ref' in option) {
        if (!references.has(option.$ref)) {
          references.set(option.$ref, expand([{ node: option, path }]));
        }
        branch = references.get(option.$ref);
      } else {
        branch = expand([{ node: option, path }]);
      }
      if (branch) {
        branches.push(branch);
        if (!includeAll) {
          break;
        }
      }
    }
    return branches;
  }

  function expand(parts: Part[], item = false): Node | undefined {
    let result: OpenAPIV3.SchemaObject;
    const required = new Set<string>();
    const properties: Record<string, Part[]> = Object.create(null);
    const items: Part[] = [];
    const alternatives: Array<{ schema: OpenAPIV3.SchemaObject; path: Node[] }> = [];
    let minItems = 0;

    // Conjuncts describe a single value. Group their child schemas before
    // expanding any child, retaining the reference path that reached each one.
    function collect({ node, path }: Part): boolean {
      if ('$ref' in node) {
        const target = lookup(root, node.$ref);
        if (!target) {
          return true;
        }
        // Allow one recursive child before looking for a terminating value.
        if (path.filter((parent) => parent === target).length >= 2) {
          return false;
        }
        return collect({ node: target, path: [...path, target] });
      }

      const { allOf, oneOf, anyOf, ...rest } = node;
      const fields = node.properties;
      for (const key of Object.keys(fields || {})) {
        if (!properties[key]) {
          properties[key] = [];
        }
        properties[key].push({ node: fields[key], path });
      }
      if ('items' in rest && rest.items) {
        items.push({ node: rest.items, path });
      }
      if (oneOf || anyOf) {
        alternatives.push({ schema: node, path });
      }
      (node.required || []).forEach((key) => required.add(key));
      minItems = Math.max(minItems, node.minItems || 0);
      // Keep untyped fragments intact for the generator. When the type is
      // known, replace properties or items with the combined expansion below.
      result = result ? _.merge({}, result, rest) : rest;
      return (allOf || []).every((option) => collect({ node: option, path }));
    }

    if (!parts.every(collect)) {
      return undefined;
    }
    if (!result) {
      return parts[0].node;
    }
    // Array generation unwraps item alternatives before checking literals.
    const literal = result.example !== undefined || result.default !== undefined;
    if (literal && !item) {
      return result;
    }
    for (const { schema, path } of alternatives) {
      for (const keyword of ['oneOf', 'anyOf'] as const) {
        const options = schema[keyword];
        if (options && options.length) {
          const branches = choices(options, path, item && keyword === 'anyOf');
          if (!branches.length) {
            return undefined;
          }
          _.merge(result, { [keyword]: branches });
        }
      }
    }
    if (literal) {
      return result;
    }

    if (result.type === 'object') {
      result.properties = Object.create(null);
      for (const key of Object.keys(properties)) {
        const value = expand(properties[key]);
        if (value) {
          result.properties[key] = value;
        } else if (required.has(key)) {
          return undefined;
        }
      }
    }
    if (result.type === 'array' && items.length) {
      const value = expand(items, true);
      if (!value) {
        return minItems ? undefined : { example: [] };
      }
      result.minItems = minItems;
      result.items = value;
    }
    return result;
  }

  const resolved = expand([{ node: root, path: [root] }]);
  if (!resolved) {
    throw new TypeError('Cannot mock a required reference cycle without a terminating value');
  }
  return resolved;
}
