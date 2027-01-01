import { describe, expect, test } from 'vitest'

import { PipeError, v } from '../../src'

describe('base', () => {
	test('assert', () => {
		const pipe = v.define<number, number>((input) => input + 1).pipe((x) => x * 2)
		expect(v.assert(pipe, 5)).toEqual(12)
		const errPipe = pipe.pipe((i) => {
			if (i < 1000) throw PipeError.root('pipe error', 0)
			return i
		})
		expect(() => v.assert(errPipe, 5)).toThrow(PipeError)
	})

	test('validate', () => {
		const pipe = v.define<number, number>((input) => input + 1).pipe((x) => x * 2)
		expect(v.validate(pipe, 5)).toEqual({ value: 12, valid: true })
		const err = PipeError.root('pipe error', 0)
		const errPipe = pipe.pipe((i) => {
			if (i < 1000) throw err
			return i
		})
		expect(v.validate(errPipe, 5)).toEqual({ error: err, valid: false })
	})

	test('protects __compiled from external replacement', () => {
		const pipe = v.string()
		expect(() => {
			;(pipe as any).__compiled = () => 123
		}).toThrow(TypeError)
		expect(v.validate(pipe, {})).toMatchObject({ valid: false })
		expect(v.validate(pipe, 'hello')).toEqual({ value: 'hello', valid: true })

		v.compile(pipe)
		expect(() => {
			;(pipe as any).__compiled = () => 123
		}).toThrow(TypeError)
		expect(() => {
			delete (pipe as any).__compiled
		}).toThrow(TypeError)
		expect(v.validate(pipe, {})).toMatchObject({ valid: false })
	})

	test('protects prev and public runtime members from external mutation', () => {
		const pipe = v.string()
		v.compile(pipe)
		expect(() => {
			;(pipe as any).prev = v.number()
		}).toThrow(TypeError)
		expect(() => {
			;(pipe as any).compile = () => []
		}).toThrow(TypeError)
		expect(() => {
			;(pipe as any).context = () => ({})
		}).toThrow(TypeError)
		expect(() => {
			;(pipe as any).schema = () => ({})
		}).toThrow(TypeError)
		expect(() => {
			;(pipe as any).pipe = () => v.any()
		}).toThrow(TypeError)
		expect(() => {
			;(pipe['~standard'] as any).validate = () => ({ value: 123 })
		}).toThrow(TypeError)

		expect(v.validate(pipe, 'hello')).toEqual({ value: 'hello', valid: true })
		v.compile(pipe)
		expect(v.validate(pipe, 'hello')).toEqual({ value: 'hello', valid: true })
	})

	test('reusing a stage in multiple pipelines does not mutate earlier pipelines', () => {
		const min = v.min(2)
		const strings = v.string().pipe(min as any)
		v.compile(strings)
		const arrays = v.array(v.number()).pipe(min as any)

		expect(strings).not.toBe(arrays)
		expect(strings).not.toBe(min)
		expect(arrays).not.toBe(min)
		expect(v.validate(strings, 'hello')).toEqual({ value: 'hello', valid: true })
		expect(v.validate(strings, 'a')).toMatchObject({ valid: false })
		expect(v.validate(arrays, [1, 2])).toEqual({ value: [1, 2], valid: true })
		expect(v.validate(arrays, 'hello')).toMatchObject({ valid: false })
		expect(min.prev).toBeUndefined()
	})

	test('reusing a multi-stage composed pipe keeps all pipelines independent', () => {
		const normalized = v.asTrimmed().pipe(v.asLowercased())
		const short = v.string().pipe(normalized)
		const long = v.string().pipe(v.min(5)).pipe(normalized)

		expect(v.validate(short, '  HI  ')).toEqual({ value: 'hi', valid: true })
		expect(v.validate(long, ' HI ')).toMatchObject({ valid: false })
		expect(v.validate(long, '  HELLO  ')).toEqual({ value: 'hello', valid: true })
		expect(v.validate(normalized, '  OK  ')).toEqual({ value: 'ok', valid: true })
	})

	test('supports repeated compilation and compilation options without descriptor errors', () => {
		const schema = v.object({
			name: v.string().pipe(v.min(3)),
			age: v.number().pipe(v.gte(18)),
		})
		const compiledFirst = v.compile(schema)
		const compiledAll = v.compile(schema, { allErrors: true })
		const compiledEarly = v.compile(schema, { allErrors: false })

		expect(typeof compiledFirst).toBe('function')
		expect(typeof compiledAll).toBe('function')
		expect(typeof compiledEarly).toBe('function')

		const allRes = v.validate(schema, { name: 'a', age: 1 })
		expect(allRes.valid).toBe(false)
		expect(v.compile(schema, { allErrors: true })).toBe(schema.__compiled)
		const multiErr = v.validate(schema, { name: 'a', age: 1 })
		expect(multiErr.valid).toBe(false)
		if (!multiErr.valid) expect(multiErr.error.messages.length).toBeGreaterThanOrEqual(2)

		v.compile(schema, { allErrors: false })
		const singleErr = v.validate(schema, { name: 'a', age: 1 })
		expect(singleErr.valid).toBe(false)
		if (!singleErr.valid) expect(singleErr.error.messages.length).toBe(1)
	})
})
