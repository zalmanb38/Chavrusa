import ShareButton from "@/components/ShareButton";

/** One calm line and the existing share button, for the empty states. */
export default function InviteBlock({ line }: { line: string }) {
  return (
    <div className="flex flex-col items-start gap-2 pt-2">
      <p className="text-[14px] text-muted">{line}</p>
      <ShareButton tone="ivory" />
    </div>
  );
}
