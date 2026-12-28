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
});
