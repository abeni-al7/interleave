/** Finding text marks paths, fields and keywords with backticks; set those in the data face. */
export function Coded({ text }: { text: string }) {
  const parts = text.split('`')
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <code key={i} className="mono">
            {p}
          </code>
        ) : (
          p
        ),
      )}
    </>
  )
}
