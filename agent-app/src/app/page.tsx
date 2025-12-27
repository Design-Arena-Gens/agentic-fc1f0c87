'use client';

import { FormEvent, useMemo, useState } from "react";
import { lookupKnowledge, detectPersian } from "@/lib/knowledge";

type Language = "fa" | "en" | "mixed";
type Role = "user" | "assistant";

type Message = {
  id: string;
  role: Role;
  content: string;
  language: Language;
  pending?: boolean;
};

type PendingSearch = {
  query: string;
  language: Exclude<Language, "mixed">;
};

const generateId = () => {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

const initialMessages: Message[] = [
  {
    id: generateId(),
    role: "assistant",
    language: "mixed",
    content:
      "سلام! من یک دستیار دو زبانه‌ی فارسی-انگلیسی هستم. می‌توانی هر سؤال آموزشی، فناورانه یا عمومی را بپرسی. اگر نیاز باشد از اینترنت چیزی یاد بگیرم، پیش از جستجو از تو اجازه می‌گیرم.\n\nHello! I am a bilingual Persian-English assistant. Ask me anything educational, tech-related, or general. If I ever need to learn from the internet, I will always ask for your permission first.",
  },
];

function pickLanguage(text: string): Exclude<Language, "mixed"> {
  return detectPersian(text) ? "fa" : "en";
}

function messageDirection(language: Language) {
  switch (language) {
    case "fa":
      return "rtl";
    case "en":
      return "ltr";
    default:
      return "auto";
  }
}

const permissionCopy = {
  fa: {
    request:
      "برای این پرسش به یادگیری از اینترنت نیاز دارم. آیا اجازه می‌دهی تنها در منابع معتبر جستجو کنم؟",
    approve: "اجازه بده",
    decline: "خیر، لازم نیست",
    searching: "در حال جستجوی منابع معتبر...",
    declined:
      "باشه! اگر مایل بودی، می‌توانم از دانسته‌های فعلی‌ام کمک کنم یا سؤال دیگری بپرسی.",
    error:
      "در بازیابی اطلاعات از منبع معتبر مشکلی پیش آمد. لطفاً بعداً دوباره تلاش کن یا سؤال دیگری بپرس.",
    successPrefix: "خلاصه‌ی فارسی:",
    englishPrefix: "English summary:",
    source: "منبع",
    learnReminder:
      "این اطلاعات از ویکی‌پدیا استخراج شد و تنها جنبه‌ی آموزشی دارد.",
  },
  en: {
    request:
      "I need to consult trustworthy sources online to answer this. May I search and learn from them for you?",
    approve: "Allow",
    decline: "No thanks",
    searching: "Searching reputable sources...",
    declined:
      "Alright! I can rely on what I already know or you can ask something else.",
    error:
      "I ran into an issue while retrieving a trusted summary. Please try again later or ask something else.",
    successPrefix: "Persian summary:",
    englishPrefix: "English summary:",
    source: "Source",
    learnReminder:
      "This information was gathered from Wikipedia for educational purposes.",
  },
};

export default function Home() {
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingSearch, setPendingSearch] = useState<PendingSearch | null>(
    null,
  );

  const userDirection = useMemo(() => messageDirection("mixed"), []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!input.trim() || loading) return;

    const content = input.trim();
    const language = pickLanguage(content);
    const userMessage: Message = {
      id: generateId(),
      role: "user",
      content,
      language,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setPendingSearch(null);

    const knowledge = lookupKnowledge(content);
    if (knowledge) {
      const assistantMessage: Message = {
        id: generateId(),
        role: "assistant",
        language: "mixed",
        content:
          language === "fa"
            ? `${knowledge.fa}\n\n${knowledge.en}`
            : `${knowledge.en}\n\n${knowledge.fa}`,
      };

      setMessages((prev) => [...prev, assistantMessage]);
      return;
    }

    const copy = permissionCopy[language];
    const permissionMessage: Message = {
      id: generateId(),
      role: "assistant",
      language,
      content: copy.request,
    };

    setMessages((prev) => [...prev, permissionMessage]);
    setPendingSearch({
      query: content,
      language,
    });
  };

  const handleSearchApprove = async () => {
    if (!pendingSearch) return;
    const copy = permissionCopy[pendingSearch.language];
    setLoading(true);

    const placeholderId = generateId();
    const placeholder: Message = {
      id: placeholderId,
      role: "assistant",
      language: pendingSearch.language,
      content: copy.searching,
      pending: true,
    };

    setMessages((prev) => [...prev, placeholder]);
    try {
      const response = await fetch("/api/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query: pendingSearch.query }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        summary: string;
        persianSummary: string;
        url: string;
        source: string;
        title: string;
      };

      const bilingualContent = [
        `${copy.successPrefix}\n${data.persianSummary}`,
        `${copy.englishPrefix}\n${data.summary}`,
        `${copy.source}: ${data.source} – ${data.url}`,
        copy.learnReminder,
      ].join("\n\n");

      setMessages((prev) =>
        prev.map((message) =>
          message.id === placeholderId
            ? {
                ...message,
                content: bilingualContent,
                language: "mixed",
                pending: false,
              }
            : message,
        ),
      );
    } catch (error) {
      console.error("Search approval failed:", error);
      setMessages((prev) =>
        prev.map((message) =>
          message.id === placeholderId
            ? {
                ...message,
                content: copy.error,
                pending: false,
              }
            : message,
        ),
      );
    } finally {
      setLoading(false);
      setPendingSearch(null);
    }
  };

  const handleSearchDecline = () => {
    if (!pendingSearch) return;
    const copy = permissionCopy[pendingSearch.language];

    const declineMessage: Message = {
      id: generateId(),
      role: "assistant",
      language: pendingSearch.language,
      content: copy.declined,
    };

    setMessages((prev) => [...prev, declineMessage]);
    setPendingSearch(null);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-slate-50 to-white pb-12">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col gap-6 px-4 py-10 md:px-8">
        <header className="flex flex-col gap-2 rounded-3xl bg-white/80 p-6 shadow-sm ring-1 ring-slate-200 backdrop-blur">
          <p className="text-sm font-semibold uppercase tracking-widest text-slate-500">
            دستیار اخلاقی
          </p>
          <h1 className="text-3xl font-semibold text-slate-900">
            دستیار هوشمند فارسی-انگلیسی
          </h1>
          <p className="text-base leading-7 text-slate-600">
            پاسخ‌ها کوتاه، مفید و اخلاقی هستند. اگر لازم باشد از اینترنت بیاموزم،
            حتماً پیش از جستجو اجازه می‌گیرم و تنها به سراغ منابع آموزشی و معتبر
            می‌روم.
          </p>
        </header>

        <main className="flex flex-1 flex-col overflow-hidden rounded-3xl bg-white/80 shadow-sm ring-1 ring-slate-200 backdrop-blur">
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-6 md:px-8">
            {messages.map((message) => (
              <ChatBubble key={message.id} message={message} />
            ))}
          </div>

          {pendingSearch && (
            <div className="border-t border-dashed border-amber-300 bg-amber-50 px-4 py-4 text-amber-900 md:px-8">
              <p className="text-sm leading-7">
                {permissionCopy[pendingSearch.language].request}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSearchApprove}
                  disabled={loading}
                  className="rounded-full bg-emerald-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-emerald-400"
                >
                  {permissionCopy[pendingSearch.language].approve}
                </button>
                <button
                  type="button"
                  onClick={handleSearchDecline}
                  disabled={loading}
                  className="rounded-full border border-amber-400 px-5 py-2 text-sm font-semibold text-amber-900 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {permissionCopy[pendingSearch.language].decline}
                </button>
              </div>
            </div>
          )}

          <form
            dir={userDirection}
            onSubmit={handleSubmit}
            className="border-t border-slate-200 bg-white/90 px-4 py-4 md:px-8"
          >
            <div className="flex flex-col gap-3 md:flex-row">
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="سؤال خود را بنویس... / Type your question..."
                rows={2}
                className="w-full resize-none rounded-2xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-800 shadow-inner transition focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="inline-flex items-center justify-center rounded-2xl bg-emerald-600 px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-emerald-400 md:w-40"
              >
                ارسال / Send
              </button>
            </div>
          </form>
        </main>
      </div>
    </div>
  );
}

function ChatBubble({ message }: { message: Message }) {
  const isUser = message.role === "user";
  const direction = messageDirection(message.language);
  const align = isUser ? "justify-end" : "justify-start";
  const bubbleStyles = isUser
    ? "bg-emerald-600 text-white shadow-sm"
    : "bg-white text-slate-800 shadow ring-1 ring-slate-200";

  return (
    <div className={`flex ${align}`}>
      <div
        className={`max-w-full whitespace-pre-line rounded-3xl px-5 py-4 text-base leading-7 md:max-w-2xl ${bubbleStyles}`}
        dir={direction}
        lang={message.language === "mixed" ? undefined : message.language}
      >
        {message.content}
      </div>
    </div>
  );
}
