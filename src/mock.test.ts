import { mock, SchemaLike } from './index';

describe('mock', () => {
  test('uses the first type in a JSON Schema type array', () => {
    // OpenAPI 3.0 only types the single-value form.
    const schema = { type: ['string', 'null'] } as unknown as SchemaLike;
    expect(mock(schema)).toStrictEqual('string');
  });

  describe('null', () => {
    test('null primitive', () => {
      const schema = {
        type: 'null',
      };
      expect(mock(schema as SchemaLike)).toStrictEqual(null);
    });
  });

  describe('boolean', () => {
    test('boolean primitive', () => {
      const schema: SchemaLike = {
        type: 'boolean',
      };
      expect(mock(schema)).toStrictEqual(true);
    });

    test('boolean with default', () => {
      const schema: SchemaLike = {
        type: 'boolean',
        default: false,
      };
      expect(mock(schema)).toStrictEqual(false);
    });
  });

  describe('number', () => {
    test('number primitive', () => {
      const schema: SchemaLike = {
        type: 'number',
      };
      expect(mock(schema)).toStrictEqual(0);
    });

    test('number with minimum', () => {
      const schema: SchemaLike = {
        type: 'number',
        minimum: 3.14,
      };
      expect(mock(schema)).toStrictEqual(3.14);
    });

    test('number with maximum', () => {
      const schema: SchemaLike = {
        type: 'number',
        maximum: -14.4,
      };
      expect(mock(schema)).toStrictEqual(-14.4);
    });

    test('number with multipleOf', () => {
      const schema: SchemaLike = {
        type: 'number',
        multipleOf: 0.6,
        minimum: 1,
      };
      expect(mock(schema)).toStrictEqual(1.2);
    });
  });

  describe('integer', () => {
    test('respects exclusive bounds at zero', () => {
      expect(mock({ type: 'integer', minimum: 0, exclusiveMinimum: true })).toStrictEqual(1);
      expect(mock({ type: 'integer', maximum: 0, exclusiveMaximum: true })).toStrictEqual(-1);
      expect(mock({ type: 'integer', minimum: 0, exclusiveMinimum: false })).toStrictEqual(0);
    });

    test('integer primitive', () => {
      const schema: SchemaLike = {
        type: 'integer',
      };
      expect(mock(schema)).toStrictEqual(0);
    });

    test('integer with maximum', () => {
      const schema: SchemaLike = {
        type: 'integer',
        maximum: -1,
      };
      expect(mock(schema)).toStrictEqual(-1);
    });

    test('integer with maximum exclusiveMaximum=true', () => {
      const schema: SchemaLike = {
        type: 'integer',
        maximum: -1,
        exclusiveMaximum: true,
      };
      expect(mock(schema)).toStrictEqual(-2);
    });

    test('integer with minimum', () => {
      const schema: SchemaLike = {
        type: 'integer',
        minimum: 1,
      };
      expect(mock(schema)).toStrictEqual(1);
    });

    test('integer with minimum exclusiveMinimum=true', () => {
      const schema: SchemaLike = {
        type: 'integer',
        minimum: 1,
        exclusiveMinimum: true,
      };
      expect(mock(schema)).toStrictEqual(2);
    });

    test('integer with multipleOf', () => {
      const schema: SchemaLike = {
        type: 'integer',
        multipleOf: 5,
        minimum: 5,
        exclusiveMinimum: true,
      };
      expect(mock(schema)).toStrictEqual(10);
    });
  });

  describe('string', () => {
    test('string primitive', () => {
      const schema: SchemaLike = {
        type: 'string',
      };
      expect(mock(schema)).toStrictEqual('string');
    });

    test('string with maxLength', () => {
      const schema: SchemaLike = {
        type: 'string',
        maxLength: 3,
      };
      expect(mock(schema)).toStrictEqual('str');
    });

    test('string with minLength', () => {
      const schema: SchemaLike = {
        type: 'string',
        minLength: 9,
      };
      expect(mock(schema)).toStrictEqual('stringstr');
    });

    test('string with format', () => {
      const schema: SchemaLike = {
        type: 'string',
        format: 'date-time',
      };
      expect(mock(schema)).toStrictEqual(new Date('1970-01-01').toJSON());
    });

    test('string with date format', () => {
      const schema: SchemaLike = {
        type: 'string',
        format: 'date',
      };
      expect(mock(schema)).toStrictEqual('1970-01-01');
    });

    test('string with byte format', () => {
      const schema: SchemaLike = {
        type: 'string',
        format: 'byte',
      };
      expect(mock(schema)).toStrictEqual('U3dhZ2dlciByb2Nrcw==');
    });

    test('string with binary format', () => {
      const schema: SchemaLike = {
        type: 'string',
        format: 'binary',
      };
      expect(mock(schema)).toStrictEqual('\x48\x65\x6C\x6C\x6F\x20\x57\x6F\x72\x6C\x64');
    });

    test('string with enum', () => {
      const schema: SchemaLike = {
        type: 'string',
        enum: ['opt1', 'opt2'],
      };
      expect(mock(schema)).toStrictEqual('opt1');
    });
  });

  describe('object', () => {
    test('object primitive', () => {
      const schema: SchemaLike = {
        type: 'object',
      };
      expect(mock(schema)).toStrictEqual({});
    });

    test('object with properties', () => {
      const schema: SchemaLike = {
        type: 'object',
        properties: {
          numberProp: {
            type: 'number',
          },
          stringProp: {
            type: 'string',
          },
        },
      };
      expect(mock(schema)).toStrictEqual({ numberProp: 0, stringProp: 'string' });
    });

    test('object with nested properties', () => {
      const schema: SchemaLike = {
        type: 'object',
        properties: {
          child: {
            type: 'object',
            properties: {
              numberProp: {
                type: 'number',
              },
              stringProp: {
                type: 'string',
              },
            },
          },
        },
      };
      expect(mock(schema)).toStrictEqual({ child: { numberProp: 0, stringProp: 'string' } });
    });
  });

  describe('array', () => {
    test('keeps sibling constraints for oneOf and every anyOf item', () => {
      const options = [{ format: 'email' }, { format: 'uri' }];
      expect(mock({ type: 'array', items: { type: 'string', oneOf: options } })).toStrictEqual(['user@example.com']);
      expect(mock({ type: 'array', items: { type: 'string', anyOf: options } })).toStrictEqual([
        'user@example.com',
        'https://example.com/path',
      ]);
    });

    test('array with items', () => {
      const schema: SchemaLike = {
        type: 'array',
        items: {
          type: 'string',
        },
      };
      expect(mock(schema)).toStrictEqual(['string']);
    });

    test('array with minItems', () => {
      const schema: SchemaLike = {
        type: 'array',
        items: {
          type: 'string',
        },
        minItems: 3,
      };
      expect(mock(schema)).toStrictEqual(['string', 'string', 'string']);
    });

    test('array with oneOf', () => {
      const schema: SchemaLike = {
        type: 'array',
        items: {
          type: 'string',
          oneOf: [
            {
              type: 'string',
              example: 'string1',
            },
            {
              type: 'string',
              example: 'string2',
            },
          ],
        },
      };
      expect(mock(schema)).toStrictEqual(['string1']);
    });

    test('array with anyOf', () => {
      const schema: SchemaLike = {
        type: 'array',
        items: {
          type: 'string',
          anyOf: [
            {
              type: 'string',
              example: 'string1',
            },
            {
              type: 'string',
              example: 'string2',
            },
          ],
        },
      };
      expect(mock(schema)).toStrictEqual(['string1', 'string2']);
    });

    test('array with anyOf + maxItems', () => {
      const schema: SchemaLike = {
        type: 'array',
        items: {
          type: 'string',
          anyOf: [
            {
              type: 'string',
              example: 'string1',
            },
            {
              type: 'string',
              example: 'string2',
            },
          ],
        },
        maxItems: 1,
      };
      expect(mock(schema)).toStrictEqual(['string1']);
    });

    test('array with anyOf + minItems', () => {
      const schema: SchemaLike = {
        type: 'array',
        items: {
          type: 'string',
          anyOf: [
            {
              type: 'string',
              example: 'string1',
            },
            {
              type: 'string',
              example: 'string2',
            },
          ],
        },
        minItems: 4,
      };
      expect(mock(schema)).toStrictEqual(['string1', 'string2', 'string2', 'string2']);
    });

    test('array with oneOf + minItems', () => {
      const schema: SchemaLike = {
        type: 'array',
        items: {
          type: 'string',
          oneOf: [
            {
              type: 'string',
              example: 'string1',
            },
            {
              type: 'string',
              example: 'string2',
            },
          ],
        },
        minItems: 4,
      };
      expect(mock(schema)).toStrictEqual(['string1', 'string1', 'string1', 'string1']);
    });
  });

  for (const keyword of ['oneOf', 'anyOf'] as const) {
    describe(keyword + ' with overlapping constraints', () => {
      test('keeps the stricter bound and its exclusivity', () => {
        expect(mock({ type: 'integer', minimum: 5, [keyword]: [{ minimum: 1 }] })).toBe(5);
        expect(mock({ type: 'integer', maximum: -5, [keyword]: [{ maximum: -1 }] })).toBe(-5);
        expect(mock({ type: 'integer', minimum: 1, exclusiveMinimum: true, [keyword]: [{ minimum: 5 }] })).toBe(5);
        expect(mock({ type: 'integer', maximum: 0, [keyword]: [{ maximum: 0, exclusiveMaximum: true }] })).toBe(-1);
      });

      test('resolves allOf on both sides before comparing bounds', () => {
        const schema: SchemaLike = {
          type: 'integer',
          minimum: 5,
          [keyword]: [{ allOf: [{ minimum: 1 }] }],
        };
        expect(mock(schema)).toBe(5);
        expect(mock({ type: 'integer', allOf: [{ maximum: -5 }], [keyword]: [{ maximum: -1 }] })).toBe(-5);
      });

      test('satisfies both multipleOf constraints', () => {
        expect(mock({ type: 'integer', minimum: 1, multipleOf: 2, [keyword]: [{ multipleOf: 3 }] })).toBe(6);
        expect(mock({ type: 'number', maximum: -0.1, multipleOf: 0.4, [keyword]: [{ multipleOf: 0.6 }] })).toBe(-1.2);
      });

      test('keeps both groups inside properties and array items', () => {
        const tight = { type: 'string' as const, [keyword]: [{ maxLength: 3 }] };
        const loose = { [keyword]: [{ maxLength: 10 }] };
        const schema: SchemaLike = {
          type: 'object',
          properties: { name: tight, tags: { type: 'array', items: tight } },
          [keyword]: [{ properties: { name: loose, tags: { items: loose } } }],
        };
        const before = JSON.stringify(schema);
        expect(mock(schema)).toStrictEqual({ name: 'str', tags: ['str'] });
        expect(JSON.stringify(schema)).toBe(before);
      });

      test('intersects whole enum values without merging their fields', () => {
        const values = [{ id: 2, extra: true }, { id: 1 }];
        const schema = { enum: values, [keyword]: [{ enum: [{ id: 1 }] }] };
        expect(mock(schema)).toStrictEqual({ id: 1 });
        expect(mock({ ...schema, type: 'object' })).toStrictEqual({ id: 1 });
        expect(values).toStrictEqual([{ id: 2, extra: true }, { id: 1 }]);
      });

      test('preserves constraints inside properties and array items', () => {
        const schema: SchemaLike = {
          type: 'object',
          properties: {
            size: { type: 'integer', minimum: 5 },
            tags: { type: 'array', items: { enum: ['red', 'blue'] } },
          },
          [keyword]: [
            { properties: { size: { minimum: 1 }, tags: { items: { enum: ['green', 'blue'] } } } },
          ],
        };
        expect(mock(schema)).toStrictEqual({ size: 5, tags: ['blue'] });
      });
    });
  }

  test('keeps the sibling anyOf when a oneOf option also contains anyOf', () => {
    expect(mock({ type: 'string', anyOf: [{ maxLength: 3 }], oneOf: [{ anyOf: [{ maxLength: 10 }] }] })).toBe('str');
  });

  describe('anyOf', () => {
    test('uses the sibling type with the first format', () => {
      const schema: SchemaLike = { type: 'string', anyOf: [{ format: 'email' }, { format: 'uri' }] };
      expect(mock(schema)).toStrictEqual('user@example.com');
    });

    test('merges object properties without changing the input schema', () => {
      const schema: SchemaLike = {
        type: 'object',
        properties: { id: { type: 'integer' } },
        anyOf: [{ properties: { name: { type: 'string' } } }],
      };
      expect(mock(schema)).toStrictEqual({ id: 0, name: 'string' });
      expect(schema.properties).toStrictEqual({ id: { type: 'integer' } });
    });

    test('anyOf with options', () => {
      const schema: SchemaLike = {
        type: 'object',
        anyOf: [
          {
            type: 'object',
            properties: {
              propA: {
                type: 'string',
                example: 'a',
              },
            },
          },
          {
            type: 'object',
            properties: {
              propB: {
                type: 'string',
                example: 'b',
              },
            },
          },
        ],
      };
      expect(mock(schema)).toStrictEqual({ propA: 'a' });
    });
  });

  describe('oneOf', () => {
    test('uses the sibling type with the first format', () => {
      const schema: SchemaLike = { type: 'string', oneOf: [{ format: 'email' }, { format: 'uri' }] };
      expect(mock(schema)).toStrictEqual('user@example.com');
    });

    test('resolves a oneOf inherited from allOf only once', () => {
      const schema: SchemaLike = { type: 'string', allOf: [{ oneOf: [{ maxLength: 3 }] }] };
      expect(mock(schema)).toStrictEqual('str');
    });

    test('oneOf with options', () => {
      const schema: SchemaLike = {
        type: 'object',
        oneOf: [
          {
            type: 'object',
            properties: {
              propA: {
                type: 'string',
                example: 'a',
              },
            },
          },
          {
            type: 'object',
            properties: {
              propB: {
                type: 'string',
                example: 'b',
              },
            },
          },
        ],
      };
      expect(mock(schema)).toStrictEqual({ propA: 'a' });
    });
  });

  describe('allOf', () => {
    test('allOf combines schemas', () => {
      const schema = {
        allOf: [
          {
            type: 'string',
          },
          {
            maxLength: 3,
          },
        ],
      };
      expect(mock(schema as SchemaLike)).toStrictEqual('str');
    });

    test('schema is not altered', () => {
      const schema = {
        allOf: [
          {
            type: 'string',
          },
          {
            maxLength: 3,
          },
        ],
      };
      const before = { ...schema };
      mock(schema as SchemaLike);
      expect(schema).toStrictEqual(before);
    });

    test('allOf overrides object properties', () => {
      const schema: SchemaLike = {
        type: 'object',
        allOf: [
          {
            type: 'object',
            properties: {
              propA: {
                type: 'string',
                example: 'a',
              },
              propB: {
                type: 'string',
                example: 'b',
              },
            },
          },
          {
            type: 'object',
            properties: {
              propB: {
                type: 'string',
                example: 'c',
              },
            },
          },
        ],
      };
      expect(mock(schema)).toStrictEqual({ propA: 'a', propB: 'c' });
    });

    test('nested allOf', () => {
      const schema: SchemaLike = {
        type: 'object',
        allOf: [
          {
            type: 'object',
            allOf: [
              {
                type: 'object',
                properties: {
                  propC: {
                    type: 'string',
                    example: 'c',
                  },
                },
              },
              {
                type: 'object',
                properties: {
                  propD: {
                    type: 'string',
                    example: 'd',
                  },
                },
              },
            ],
            properties: {
              propB: {
                type: 'string',
                example: 'b',
              },
            },
          },
        ],
        properties: {
          propA: {
            type: 'string',
            example: 'a',
          },
        },
      };
      expect(mock(schema)).toStrictEqual({ propA: 'a', propB: 'b', propC: 'c', propD: 'd' });
    });
  });
});
