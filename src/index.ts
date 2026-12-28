import { mock as generate, SchemaLike } from './mock';
import { resolveReferences, SchemaDocument } from './references';

export { SchemaLike };

export function mock(schema: SchemaDocument): any {
  return generate(resolveReferences(schema) as SchemaLike);
}
