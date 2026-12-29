import _ from 'lodash';
import { OpenAPIV3 } from 'openapi-types';

export type SchemaLike = OpenAPIV3.SchemaObject;

function resolveAllOf(schema: SchemaLike): SchemaLike {
  const { allOf, ...siblings } = schema;
  if (!allOf || !allOf.length) {
    return schema;
  }
  return allOf.reduce<SchemaLike>(
    (combined, branch) => combineAlternative(combined, branch as SchemaLike),
    siblings as SchemaLike,
  );
}

// Express both decimal steps in the same units before taking their least common multiple.
function commonMultiple(a: number, b: number): number {
  const steps = [a, b].map((step) => {
    const [mantissa, power] = step.toExponential().split('e');
    const digits = mantissa.replace('.', '');
    return { digits, exponent: Number(power) + 1 - digits.length };
  });
  const scale = Math.min(steps[0].exponent, steps[1].exponent);
  const [left, right] = steps.map(({ digits, exponent }) => BigInt(digits + '0'.repeat(exponent - scale)));
  let x = left;
  let y = right;
  while (y) {
    [x, y] = [y, x % y];
  }
  return Number(String((left / x) * right) + 'e' + scale);
}

// A selected alternative must also satisfy constraints next to oneOf/anyOf.
// Merge only schema positions recursively. In particular, enum members are data.
function combineAlternative(base: SchemaLike, option: SchemaLike): SchemaLike {
  base = resolveAllOf(base);
  option = resolveAllOf(option);
  const result = { ...base, ...option };
  for (const key of ['minimum', 'minLength', 'minItems'] as const) {
    if (base[key] !== undefined && option[key] !== undefined) {
      result[key] = Math.max(base[key], option[key]);
    }
  }
  for (const key of ['maximum', 'maxLength', 'maxItems'] as const) {
    if (base[key] !== undefined && option[key] !== undefined) {
      result[key] = Math.min(base[key], option[key]);
    }
  }

  // Exclusive flags apply to the winning bound, or to either side of a tie.
  result.exclusiveMinimum =
    (result.minimum === base.minimum && base.exclusiveMinimum) ||
    (result.minimum === option.minimum && option.exclusiveMinimum);
  result.exclusiveMaximum =
    (result.maximum === base.maximum && base.exclusiveMaximum) ||
    (result.maximum === option.maximum && option.exclusiveMaximum);

  if (base.multipleOf && option.multipleOf) {
    result.multipleOf = commonMultiple(base.multipleOf, option.multipleOf);
  }
  // Nest the other group inside each option. This keeps both groups in force
  // without building a Cartesian product of alternatives.
  for (const key of ['oneOf', 'anyOf'] as const) {
    if (base[key] && option[key]) {
      result[key] = base[key].map((branch) => combineAlternative(branch as SchemaLike, { [key]: option[key] }));
    }
  }
  if (base.enum && option.enum) {
    result.enum = _.intersectionWith(base.enum, option.enum, _.isEqual);
  }
  if (base.properties && option.properties) {
    result.properties = _.mapValues({ ...base.properties, ...option.properties }, (value, key) => {
      if (_.has(base.properties, [key]) && _.has(option.properties, [key])) {
        return combineAlternative(base.properties[key] as SchemaLike, option.properties[key] as SchemaLike);
      }
      return value;
    });
  }
  if ('items' in base && 'items' in option && 'items' in result) {
    result.items = combineAlternative(base.items as SchemaLike, option.items as SchemaLike);
  }
  return result;
}

export function mock(schema: SchemaLike): any {
  // allOf, merge all subschemas
  schema = resolveAllOf(schema);

  // use specified example
  if (schema.example !== undefined) {
    return schema.example;
  }

  // use default
  if (schema.default !== undefined) {
    return schema.default;
  }

  // Keep sibling constraints without reapplying the selected branch.
  for (const keyword of ['oneOf', 'anyOf'] as const) {
    const options = schema[keyword];
    if (options && options[0]) {
      const siblings = _.omit(schema, keyword);
      return mock(combineAlternative(siblings as SchemaLike, options[0] as SchemaLike));
    }
  }

  if (_.isArray(schema.enum)) {
    return schema.enum[0];
  }

  // get type, use first if array
  const type: string = _.isArray(schema.type) ? schema.type[0] : schema.type;

  if (type === 'object') {
    const obj = schema as OpenAPIV3.NonArraySchemaObject;
    const { properties } = obj;
    if (!properties) {
      return {};
    }
    return _.mapValues(properties, mock);
  }

  if (type === 'array') {
    const array = schema as OpenAPIV3.ArraySchemaObject;
    const items = array.items as SchemaLike;
    if (!items) {
      return [];
    }
    const examples = [];
    let example = items;
    if (items.anyOf) {
      // Keep item constraints while generating one example for each anyOf option.
      for (const option of items.anyOf) {
        example = { ...items, anyOf: [option] };
        examples.push(mock(example));
      }
    }
    // if minItems is set make sure we have at least that many items
    const minItems = array.minItems || 1;
    while (examples.length < minItems) {
      examples.push(mock(example));
    }
    // limit to max items if applicable
    return array.maxItems ? _.take(examples, array.maxItems) : examples;
  }

  if (type === 'string') {
    const { format } = schema;
    const formatExamples: { [format: string]: string } = {
      binary: '\x48\x65\x6C\x6C\x6F\x20\x57\x6F\x72\x6C\x64',
      byte: 'U3dhZ2dlciByb2Nrcw==',
      email: 'user@example.com',
      hostname: 'example.com',
      ipv4: '8.8.8.8',
      ipv6: '2001:4860:4860::8888',
      uri: 'https://example.com/path',
      'uri-reference': '/path#anchor',
      'uri-template': '/path/{param}',
      'json-pointer': '/foo/bar',
      date: '1970-01-01',
      'date-time': new Date('1970-01-01').toJSON(),
      uuid: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
      _default: 'string',
    };
    const val = formatExamples[format] || formatExamples._default;
    const minln = !_.isNil(schema.minLength) ? schema.minLength : 0;
    const maxln = !_.isNil(schema.maxLength) ? schema.maxLength : val.length;
    if (val === formatExamples._default && val.length < minln) {
      return _.padEnd(val, minln, val);
    }
    return val.substr(0, _.clamp(val.length, minln, maxln));
  }

  if (type === 'number') {
    let min = schema.minimum ? schema.minimum : -Number.MAX_VALUE;
    let max = schema.maximum ? schema.maximum : Number.MAX_VALUE;
    if (schema.multipleOf) {
      min = Math.ceil(min / schema.multipleOf) * schema.multipleOf;
      max = Math.floor(max / schema.multipleOf) * schema.multipleOf;
    }
    return _.clamp(0, min, max);
  }

  if (type === 'integer') {
    const schemaMin = !_.isNil(schema.minimum) && schema.exclusiveMinimum ? schema.minimum + 1 : schema.minimum;
    const schemaMax = !_.isNil(schema.maximum) && schema.exclusiveMaximum ? schema.maximum - 1 : schema.maximum;
    let min = !_.isNil(schemaMin) ? schemaMin : Number.MIN_SAFE_INTEGER;
    let max = !_.isNil(schemaMax) ? schemaMax : Number.MAX_SAFE_INTEGER;
    if (schema.multipleOf) {
      const step = Number.isInteger(schema.multipleOf) ? schema.multipleOf : commonMultiple(1, schema.multipleOf);
      min = Math.ceil(min / step) * step;
      max = Math.floor(max / step) * step;
    }
    return _.clamp(0, min, max);
  }

  if (type === 'null') {
    return null;
  }

  if (type === 'boolean') {
    return true;
  }

  // unknown type
  return {};
}
