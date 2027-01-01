import { HomeDrop } from '@/components/home/HomeDrop'
import { ToolLists } from '@/components/home/ToolLists'

export default function Home() {
  return (
    <>
      <HomeDrop />
      <div className="wrap all-tools">
        <ToolLists />
      </div>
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
