import React from 'react';
import { ExternalLink, MessageSquare } from 'lucide-react';

const FEEDBACK_DOC_URL = 'https://docs.google.com/document/d/19GRyDVMCyLWqF5-DptRL0jBUEEIVlMS9spVsdfea6G8/edit?usp=drive_link';

export const Feedback: React.FC = () => {
    return (
        <div className="space-y-4 h-[calc(100vh-6.5rem)] flex flex-col">
            <div className="flex items-center justify-between shrink-0">
                <div>
                    <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                        <MessageSquare className="w-5 h-5" />
                        <span>Góp Ý & Phản Hồi</span>
                    </h1>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Tài liệu đóng góp ý kiến nâng cấp và cải tiến hệ thống
                    </p>
                </div>
                <a
                    href={FEEDBACK_DOC_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Mở tab mới</span>
                </a>
            </div>

            <div className="flex-1 bg-white dark:bg-[#121215] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-xs">
                <iframe
                    src={FEEDBACK_DOC_URL}
                    width="100%"
                    height="100%"
                    className="w-full h-full border-0"
                    title="Góp Ý & Phản Hồi"
                />
            </div>
        </div>
    );
};

export default Feedback;
