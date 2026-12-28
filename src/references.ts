import { OpenAPIV3 } from 'openapi-types';

type Node = OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject;
type Definitions = Record<string, Node>;
export type SchemaDocument = Node & { definitions?: Definitions; $defs?: Definitions };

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
  // All conjuncts describe the same value. Gather their constraints before
  // expanding children, keeping reference paths separate for each conjunct.
  function constraints(schema: OpenAPIV3.SchemaObject) {
    const seen = new Set<Node>();
    const required = new Set<string>();
    let type: OpenAPIV3.SchemaObject['type'];
    let minItems = 0;

    function visit(node: Node) {
      if (seen.has(node)) {
        return;
      }
      seen.add(node);
      if ('$ref' in node) {
        const target = lookup(root, node.$ref);
        if (target) {
          visit(target);
        }
        return;
      }
      type = node.type || type;
      minItems = Math.max(minItems, node.minItems || 0);
      (node.required || []).forEach((key) => required.add(key));
      (node.allOf || []).forEach(visit);
    }

    visit(schema);
    return { type, required, minItems };
  }

  function choices(options: Node[], path: Node[], includeAll: boolean): Node[] {
    // Cache even failed references, but only among alternatives on this path.
    const references = new Map<string, Node | undefined>();
    const branches: Node[] = [];
    for (const option of options) {
      let branch: Node | undefined;
      if ('$ref' in option) {
        if (!references.has(option.$ref)) {
          references.set(option.$ref, expand(option, path));
        }
        branch = references.get(option.$ref);
      } else {
        branch = expand(option, path);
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

  function expand(
    node: Node,
    path: Node[],
    item = false,
    context?: ReturnType<typeof constraints>,
  ): Node | undefined {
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
      return expand(target, [...path, target], item, context);
    }

    if (node.example !== undefined || node.default !== undefined) {
      return node;
    }

    const result = { ...node };
    const rules = context || constraints(node);
    if (node.allOf) {
      const branches: Node[] = [];
      for (const option of node.allOf) {
        const branch = expand(option, path, false, rules);
        if (!branch) {
          return undefined;
        }
        branches.push(branch);
      }
      result.allOf = branches;
    }

    if (rules.type === 'object' && node.properties) {
      const properties: Definitions = Object.create(null);
      for (const key of Object.keys(node.properties)) {
        const value = expand(node.properties[key], path);
        if (value) {
          properties[key] = value;
        } else if (rules.required.has(key)) {
          return undefined;
        }
      }
      result.properties = properties;
    }
    if (rules.type === 'array' && 'items' in result && result.items) {
      const items = expand(result.items, path, true);
      if (!items) {
        return rules.minItems ? undefined : { example: [] };
      }
      result.items = items;
    }
    for (const keyword of ['oneOf', 'anyOf'] as const) {
      const options = node[keyword];
      if (options && options.length) {
        // Only array items generate a value for every anyOf option.
        const branches = choices(options, path, item && keyword === 'anyOf');
        if (!branches.length) {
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
