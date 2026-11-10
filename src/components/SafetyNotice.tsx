export default function SafetyNotice() {
  return (
    <aside role="note" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
      <h2 className="font-semibold">Safety first</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Mount the phone and finish setup while parked.</li>
        <li>Never interact with the app while driving.</li>
        <li>Recording is for practice only. It is not the official DMV test.</li>
        <li>Your video stays on this device. Nothing is uploaded.</li>
      </ul>
    </aside>
  )
}
