// Small random scenarios that make transactions collide: few rows, few values, every statement kind.

export function randomScenario(random: () => number): string {
  const int = (n: number) => Math.floor(random() * n)
  const pick = <T>(list: T[]): T => list[int(list.length)]!
  const where = () => pick(['id = 1', 'id = 2', 'id = 3', 'v > 5', 'v <= 5', 'g = 0', 'g = 1 and v < 9', 'id <> 2', 'not (g = 1) or v = 5'])
  const tx = (name: string, size: number) => {
    const out = [`transaction ${name}:`]
    let saved = false
    for (let i = 0; i < size; i++) {
      const v = saved && int(2) ? `:a + ${int(3)}` : pick(['v + 1', 'v * 2', 'v - 3', '7'])
      const kind = int(10)
      if (kind < 2) {
        out.push(`  a = select ${pick(['count(*)', 'sum(v)', 'max(v)'])} from t where ${where()};`)
        // sum and max are null over no rows; stop there rather than write a null.
        out.push('  require :a is not null;')
        saved = true
      } else if (kind < 3) out.push(`  select id, v from t where ${where()};`)
      else if (kind < 4) out.push(`  select id, v from t where ${where()} for ${pick(['update', 'share'])};`)
      else if (kind < 8) out.push(`  update t set v = ${v}${int(4) ? '' : ', g = 1 - g'} where ${where()};`)
      else if (kind < 9) out.push(`  insert into t values (${pick([2, 4, 5])}, ${int(10)}, ${int(2)});`)
      else out.push(`  delete from t where ${where()};`)
      if (!int(6)) out.push('  require :rows > 0;')
    }
    return out.join('\n')
  }
  const rows = [1, 2, 3].map((id) => `(${id}, ${int(10)}, ${int(2)})`).join(', ')
  const three = int(4) === 0
  return [`setup:\n  create table t (id int primary key, v int, g int);\n  insert into t values ${rows};`, tx('one', three ? 1 + int(2) : 2 + int(2)), tx('two', three ? 1 + int(2) : 2 + int(2)), ...(three ? [tx('three', 1)] : [])].join('\n\n') + '\n'
}
