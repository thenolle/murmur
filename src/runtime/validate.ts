import { AppError } from './errors.ts'

export interface Schema<T> {
  readonly parse: (value: unknown, path: string, issues: string[]) => T
}

export type Infer<S> = S extends Schema<infer T> ? T : never

function string(options: { min?: number; max?: number; pattern?: RegExp; trim?: boolean } = {}): Schema<string> {
  return {
    parse(value, path, issues) {
      if (typeof value !== 'string') {
        issues.push(`${path}: expected a string`)
        return ''
      }
      const text = options.trim === false ? value : value.trim()
      if (options.min !== undefined && text.length < options.min) issues.push(`${path}: at least ${options.min} characters`)
      if (options.max !== undefined && text.length > options.max) issues.push(`${path}: at most ${options.max} characters`)
      if (options.pattern && !options.pattern.test(text)) issues.push(`${path}: invalid format`)
      return text
    }
  }
}

function int(options: { min?: number; max?: number } = {}): Schema<number> {
  return {
    parse(value, path, issues) {
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        issues.push(`${path}: expected an integer`)
        return 0
      }
      if (options.min !== undefined && value < options.min) issues.push(`${path}: at least ${options.min}`)
      if (options.max !== undefined && value > options.max) issues.push(`${path}: at most ${options.max}`)
      return value
    }
  }
}

function number(options: { min?: number; max?: number } = {}): Schema<number> {
  return {
    parse(value, path, issues) {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        issues.push(`${path}: expected a number`)
        return 0
      }
      if (options.min !== undefined && value < options.min) issues.push(`${path}: at least ${options.min}`)
      if (options.max !== undefined && value > options.max) issues.push(`${path}: at most ${options.max}`)
      return value
    }
  }
}

function boolean(): Schema<boolean> {
  return {
    parse(value, path, issues) {
      if (typeof value !== 'boolean') issues.push(`${path}: expected a boolean`)
      return value === true
    }
  }
}

function oneOf<const T extends readonly string[]>(values: T): Schema<T[number]> {
  return {
    parse(value, path, issues) {
      if (typeof value !== 'string' || !values.includes(value)) {
        issues.push(`${path}: expected one of ${values.join(', ')}`)
        return values[0] as T[number]
      }
      return value
    }
  }
}

function optional<T>(inner: Schema<T>): Schema<T | undefined> {
  return {
    parse(value, path, issues) {
      return value === undefined || value === null ? undefined : inner.parse(value, path, issues)
    }
  }
}

function array<T>(inner: Schema<T>, options: { max?: number } = {}): Schema<T[]> {
  return {
    parse(value, path, issues) {
      if (!Array.isArray(value)) {
        issues.push(`${path}: expected an array`)
        return []
      }
      if (options.max !== undefined && value.length > options.max) issues.push(`${path}: at most ${options.max} items`)
      return value.map((item, index) => inner.parse(item, `${path}[${index}]`, issues))
    }
  }
}

function object<S extends Record<string, Schema<unknown>>>(shape: S): Schema<{ [K in keyof S]: Infer<S[K]> }> {
  type Result = { [K in keyof S]: Infer<S[K]> }
  return {
    parse(value, path, issues) {
      const out: Record<string, unknown> = {}
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        issues.push(`${path}: expected an object`)
        return out as Result
      }
      const record = value as Record<string, unknown>
      for (const key of Object.keys(record)) {
        if (!Object.hasOwn(shape, key)) issues.push(`${path}.${key}: unknown field`)
      }
      for (const [key, schema] of Object.entries(shape)) {
        out[key] = schema.parse(record[key], `${path}.${key}`, issues)
      }
      return out as Result
    }
  }
}

export const v = { string, int, number, boolean, oneOf, optional, array, object }

export function validate<T>(schema: Schema<T>, value: unknown): T {
  const issues: string[] = []
  const result = schema.parse(value, '$', issues)
  if (issues.length > 0) throw new AppError('bad_request', 'Invalid request', { issues })
  return result
}