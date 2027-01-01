import Link from 'next/link'
import { HomeDrop } from '@/components/home/HomeDrop'
import { TOOL_LIST } from '@/lib/tools'

export default function Home() {
  return (
    <>
      <HomeDrop />
      <section className="wrap all-tools">
        <h2>Or start with a tool</h2>
        <ul className="rows">
          {TOOL_LIST.map((tool) => (
            <li key={tool.id}>
              <Link className="row-link" href={tool.href}>
                <strong>{tool.name}</strong>
                <span>{tool.line}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="promise">
        <div className="wrap">
          <h2>Nothing is uploaded</h2>
          <div>
            <p>Every tool runs inside this page, on your phone or computer. Your files are never sent to a server, so there is no account, no queue and no daily limit.</p>
            <p>The page is also set up so that the browser blocks it from sending anything to other sites.</p>
          </div>
        </div>
      </section>
    </>
  )
}
