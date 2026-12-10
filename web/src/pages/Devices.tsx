import { ReaderName } from '../components/ReaderName'
import { ReadOnIpad } from '../components/ReadOnIpad'
import { SetUpKindle } from '../components/SetUpKindle'
import { PageHeader } from '../components/ui'

/** Putting the child's paper on a Kindle or an iPad: the addresses for the child shown now, and the steps. The server itself is on its own page (Runs). */
export function Devices() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Devices" subtitle="Put the paper on a Kindle or a tablet" />
      <SetUpKindle />
      <ReadOnIpad />
      <ReaderName />
    </div>
  )
}
