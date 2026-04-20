import { ComplianceChat } from "@/components/chat/ComplianceChat";

type ChatPageProps = {
  searchParams?: {
    regulationId?: string | string[];
    title?: string | string[];
    source?: string | string[];
  };
};

function getSearchParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

export default function ChatPage({ searchParams }: ChatPageProps) {
  const regulationId = getSearchParam(searchParams?.regulationId);
  const title = getSearchParam(searchParams?.title);
  const source = getSearchParam(searchParams?.source);

  return (
    <ComplianceChat
      initialAttachment={
        regulationId && title
          ? {
              id: regulationId,
              title,
              source
            }
          : null
      }
    />
  );
}
