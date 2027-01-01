import { HomeDrop } from '@/components/home/HomeDrop'
import { Promise } from '@/components/home/Promise'
import { ToolLists } from '@/components/home/ToolLists'

export default function Home() {
  return (
    <>
      <HomeDrop />
      <div className="wrap all-tools">
        <ToolLists />
      </div>
      <Promise />
    </>
  )
}
