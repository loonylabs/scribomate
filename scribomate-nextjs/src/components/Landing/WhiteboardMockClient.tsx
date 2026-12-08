'use client';

import { motion, type Variants } from 'framer-motion';

interface WhiteboardMockClientProps {
  userInitials: string;
  msg1User: string;
  msg2AiIntro: string;
  msg2AiOption1Bold: string;
  msg2AiOption1: string;
  msg2AiOption2Bold: string;
  msg2AiOption2: string;
  msg2AiOutro: string;
  msg3User: string;
  statusReady: string;
  statusButton: string;
}

export function WhiteboardMockClient({
  userInitials,
  msg1User,
  msg2AiIntro,
  msg2AiOption1Bold,
  msg2AiOption1,
  msg2AiOption2Bold,
  msg2AiOption2,
  msg2AiOutro,
  msg3User,
  statusReady,
  statusButton,
}: WhiteboardMockClientProps) {
  // Container variant that triggers children staggered animations
  const containerVariants: Variants = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: 0.8, // 0.8s gap between bubble entrances
      },
    },
  };

  const bubbleVariants: Variants = {
    hidden: { opacity: 0, y: 15, scale: 0.96 },
    visible: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: {
        type: 'spring',
        stiffness: 70,
        damping: 15,
      },
    },
  };

  return (
    <motion.div
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.25 }}
      variants={containerVariants}
      aria-hidden="true"
      className="rounded-2xl bg-card p-6 lg:p-7 shadow-2xl border border-border/40 rotate-[1deg]"
    >
      <div className="flex items-center gap-2 pb-3.5 mb-4 text-xs font-bold uppercase tracking-[0.18em] text-text-muted border-b border-border/40">
        <span className="w-2 h-2 rounded-full bg-violet-500" />
        Whiteboard
      </div>

      <div className="flex flex-col gap-4">
        {/* User msg 1 */}
        <motion.div variants={bubbleVariants}>
          <Bubble side="user" initials={userInitials}>
            {msg1User}
          </Bubble>
        </motion.div>

        {/* AI msg with bullets */}
        <motion.div variants={bubbleVariants}>
          <Bubble side="ai">
            <p className="mb-2.5">{msg2AiIntro}</p>
            <ul className="flex flex-col gap-2 mb-2.5">
              <li className="rounded-md border-l-[3px] border-violet-400 bg-violet-500/8 px-3 py-2 text-[13px] leading-snug">
                <strong className="font-semibold text-violet-700 dark:text-violet-300">
                  {msg2AiOption1Bold}
                </strong>{' '}
                — {msg2AiOption1}
              </li>
              <li className="rounded-md border-l-[3px] border-violet-400 bg-violet-500/8 px-3 py-2 text-[13px] leading-snug">
                <strong className="font-semibold text-violet-700 dark:text-violet-300">
                  {msg2AiOption2Bold}
                </strong>{' '}
                — {msg2AiOption2}
              </li>
            </ul>
            <p>{msg2AiOutro}</p>
          </Bubble>
        </motion.div>

        {/* User msg 2 */}
        <motion.div variants={bubbleVariants}>
          <Bubble side="user" initials={userInitials}>
            {msg3User}
          </Bubble>
        </motion.div>
      </div>

      {/* Status row */}
      <motion.div
        variants={bubbleVariants}
        className="flex items-center justify-between gap-3 mt-5 pt-4 border-t border-border/40"
      >
        <div className="flex items-center gap-2 text-xs text-text-muted">
          <span className="w-1.5 h-1.5 rounded-full bg-mint-500 animate-pulse" />
          {statusReady}
        </div>
        <span className="rounded-full bg-gradient-to-br from-mint-500 to-violet-500 px-4 py-2 text-[12px] font-semibold text-white shadow-md transition-transform duration-300 hover:scale-105">
          {statusButton} →
        </span>
      </motion.div>
    </motion.div>
  );
}

function Bubble({
  side,
  initials,
  children,
}: {
  side: 'user' | 'ai';
  initials?: string;
  children: React.ReactNode;
}) {
  if (side === 'user') {
    return (
      <div className="flex flex-row-reverse items-end gap-2.5 self-end max-w-[92%] ml-auto">
        <div className="w-7 h-7 rounded-full bg-violet-500 text-white text-[13px] font-semibold flex items-center justify-center flex-shrink-0">
          {initials}
        </div>
        <div className="rounded-2xl rounded-br-sm bg-violet-500 text-white px-3.5 py-2.5 text-[13.5px] leading-snug">
          {children}
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-end gap-2.5 self-start max-w-[92%]">
      <div className="w-7 h-7 rounded-full bg-card border border-border text-violet-500 text-[13px] font-semibold flex items-center justify-center flex-shrink-0">
        ✦
      </div>
      <div className="rounded-2xl rounded-bl-sm bg-card border border-border/40 text-text-primary px-3.5 py-2.5 text-[13.5px] leading-snug shadow-sm">
        {children}
      </div>
    </div>
  );
}
