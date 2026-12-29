import { useEffect, useState } from 'react'

type Health = { database: string; redis: string }

/** A first page that proves the browser reaches the API, MySQL and Redis. */
export default function App() {
  const [health, setHealth] = useState<Health | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    fetch('/api/health')
      .then((response) => response.json())
      .then((body: Health) => setHealth(body))
      .catch(() => setFailed(true))
  }, [])

  return (
    <main>
      <h1>Kids Clinic</h1>
      {failed && <p role="alert">The API did not answer.</p>}
      {!failed && !health && <p>Checking…</p>}
      {health && (
        <dl>
          <dt>Database</dt>
          <dd>{health.database}</dd>
          <dt>Redis</dt>
          <dd>{health.redis}</dd>
        </dl>
      )}
    </main>
  )
}
