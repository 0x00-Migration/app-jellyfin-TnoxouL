export interface Caller {
  readonly id: string
  readonly admin: boolean
  readonly authorization: string
}

export const json = (body: unknown, status = 200) => Response.json(body, { status })
export const failure = (status: number, message: string) => json({ error: message }, status)

export class Upstream {
  constructor(private readonly url: (path: string) => string) {}

  async caller(req: Request): Promise<Caller | null> {
    const authorization = req.headers.get('authorization')
    if (!authorization) return null
    const res = await fetch(this.url('/Users/Me'), { headers: { authorization } })
    if (!res.ok) return null
    const me = (await res.json()) as { Id: string; Policy?: { IsAdministrator?: boolean } }
    return { id: me.Id, admin: Boolean(me.Policy?.IsAdministrator), authorization }
  }

  async get<T>(caller: Caller, path: string): Promise<T | null> {
    const res = await fetch(this.url(path), { headers: { authorization: caller.authorization } })
    return res.ok ? ((await res.json()) as T) : null
  }

  async refreshLibrary(caller: Caller): Promise<void> {
    await fetch(this.url('/Library/Refresh'), { method: 'POST', headers: { authorization: caller.authorization } })
  }
}
