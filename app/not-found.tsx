import { ToolLists } from '@/components/home/ToolLists'

export default function NotFound() {
  return (
    <div className="wrap tool stack">
      <h1>There is no page here</h1>
      <p>The link may be old. These all work:</p>
      <ToolLists />
    </div>
  )
}
