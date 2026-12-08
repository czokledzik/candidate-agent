// Test stand-in for the "cloudflare:workers" module: just enough DurableObject for the Budget class.
export class DurableObject<E = unknown> {
  constructor(
    readonly ctx: unknown,
    readonly env: E,
  ) {}
}
