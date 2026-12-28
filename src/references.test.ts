import { mock, SchemaLike } from './index';

describe('local references', () => {
  test('ends a recursive tree by omitting optional branches, never by violating minItems', () => {
    const tree: SchemaLike = {
      type: 'object',
      properties: {
        value: { type: 'string' },
        branches: { type: 'array', items: { $ref: '#/definitions/tree' }, minItems: 1 },
      },
      required: ['value'],
    };
    const schema = {
      type: 'object' as const,
      properties: { name: { type: 'string' as const }, tree: { $ref: '#/definitions/tree' } },
      definitions: { tree },
    };
    const before = JSON.stringify(schema);

    expect(mock(schema)).toStrictEqual({
      name: 'string',
      tree: { value: 'string', branches: [{ value: 'string' }] },
    });
    expect(JSON.stringify(schema)).toBe(before);
  });

  test('expands siblings and repeated array items independently', () => {
    const child = { $ref: '#/$defs/child' };
    const result = mock({
      type: 'object',
      properties: { left: child, right: child, list: { type: 'array', items: child, minItems: 2 } },
      $defs: { child: { type: 'object', properties: { value: { type: 'boolean' } } } },
    });
    const value = { value: true };
    expect(result).toStrictEqual({ left: value, right: value, list: [value, value] });
    expect(result.left).not.toBe(result.right);
    expect(result.list[0]).not.toBe(result.list[1]);
  });

  test('uses an empty array to terminate a required branch when zero items are allowed', () => {
    expect(mock({ type: 'array', items: { $ref: '#' }, minItems: 0 })).toStrictEqual([[]]);
  });

  test('reports a required cycle that cannot terminate', () => {
    expect(() => mock({ type: 'array', items: { $ref: '#' }, minItems: 1 })).toThrow(/required reference cycle/);
    expect(() => mock({ type: 'object', properties: { self: { $ref: '#' } }, required: ['self'] })).toThrow(
      /required reference cycle/,
    );
  });

  test('resolves escaped pointer tokens and follows chained references', () => {
    expect(
      mock({
        $ref: '#/definitions/link',
        definitions: {
          link: { $ref: '#/definitions/a~1b~0c%20d' },
          'a/b~c d': { type: 'integer', minimum: 3 },
        },
      }),
    ).toStrictEqual(3);
  });

  test('can select a terminating alternative when a reference repeats', () => {
    expect(
      mock({
        oneOf: [
          { type: 'object', properties: { next: { $ref: '#' } }, required: ['next'] },
          { type: 'string' },
        ],
      }),
    ).toStrictEqual({ next: 'string' });
  });

  test('keeps literal references in example data and leaves unsupported references alone', () => {
    const example = { $ref: '#' };
    expect(mock({ example })).toStrictEqual(example);
    expect(mock({ $ref: 'https://example.com/schema' })).toStrictEqual({});
    expect(mock({ $ref: '#/definitions/missing' })).toStrictEqual({});
  });

  for (const keyword of ['anyOf', 'oneOf'] as const) {
    test('visits repeated ' + keyword + ' targets a bounded number of times', () => {
      let visits = 0;
      const definitions: Record<string, SchemaLike> = {
        leaf: {
          get type(): 'string' {
            visits++;
            return 'string';
          },
        },
      };
      let link = { $ref: '#/definitions/leaf' };
      for (let i = 0; i < 6; i++) {
        definitions[i] = { [keyword]: [link, link] };
        link = { $ref: '#/definitions/' + i };
      }

      expect(mock({ ...link, definitions })).toBe('string');
      expect(visits).toBeLessThanOrEqual(6);

      // Repeated failing branches must also stay bounded before a fallback.
      visits = 0;
      definitions.leaf = {
        get type(): 'object' {
          visits++;
          return 'object';
        },
        properties: { self: { $ref: '#/definitions/leaf' } },
        required: ['self'],
      };
      expect(mock({ oneOf: [link, { type: 'boolean' }], definitions })).toBe(true);
      expect(visits).toBeLessThanOrEqual(6);
    });
  }

  test('keeps each item anyOf option even when a normal choice uses the same reference', () => {
    const choice = { $ref: '#/definitions/choice' };
    expect(
      mock({
        type: 'object',
        properties: { first: choice, list: { type: 'array', items: choice } },
        definitions: { choice: { anyOf: [{ type: 'boolean' }, { type: 'string' }] } },
      }),
    ).toStrictEqual({ first: true, list: [true, 'string'] });
  });

  test('decodes the entire local pointer and leaves invalid fragments unresolved', () => {
    const definitions = { value: { type: 'boolean' as const } };
    expect(mock({ $ref: '#%2Fdefinitions%2Fvalue', definitions })).toBe(true);
    expect(mock({ $ref: '#definitions/value', definitions })).toStrictEqual({});
    expect(mock({ $ref: '#/definitions/%ZZ', definitions })).toStrictEqual({});
  });

  test('ignores object cycles on strings', () => {
    expect(mock({ type: 'string', properties: { self: { $ref: '#' } }, required: ['self'] })).toBe('string');
  });

  test('ignores irrelevant cycles when a conjunct supplies the scalar type', () => {
    const schema = {
      properties: { self: { $ref: '#' } },
      required: ['self'],
      items: { $ref: '#' },
      minItems: 1,
      allOf: [{ $ref: '#/definitions/text' }],
      definitions: { text: { type: 'string' as const } },
    };
    expect(mock(schema)).toBe('string');
  });

  test('honors required from allOf before omitting a cyclic property', () => {
    expect(() =>
      mock({ type: 'object', properties: { self: { $ref: '#' } }, allOf: [{ required: ['self'] }] }),
    ).toThrow(TypeError);
  });

  test('honors minItems from allOf before terminating a cyclic array', () => {
    expect(() => mock({ type: 'array', items: { $ref: '#' }, allOf: [{ minItems: 1 }] })).toThrow(TypeError);
  });

  test('combines required across nested and referenced conjuncts', () => {
    expect(() =>
      mock({
        allOf: [{ $ref: '#/definitions/node' }, { allOf: [{ required: ['self'] }] }, { required: ['other'] }],
        definitions: { node: { type: 'object', properties: { self: { $ref: '#' } } } },
      }),
    ).toThrow(TypeError);
  });

  test('combines minItems across nested and referenced conjuncts', () => {
    expect(() =>
      mock({
        allOf: [{ type: 'array', items: { $ref: '#' } }, { $ref: '#/definitions/limit' }, { minItems: 0 }],
        definitions: { limit: { allOf: [{ minItems: 1 }] } },
      }),
    ).toThrow(TypeError);
  });
});
