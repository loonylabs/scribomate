'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';

interface Step {
  label: string;
}

interface StepProgressIndicatorProps {
  steps: Step[];
  currentStep: number; // 0-indexed
}

export const StepProgressIndicator: React.FC<StepProgressIndicatorProps> = ({
  steps,
  currentStep,
}) => {
  return (
    <div
      className="flex flex-row items-center justify-center mb-8"
      role="progressbar"
      aria-label={`Step ${currentStep + 1} of ${steps.length}`}
      aria-valuenow={currentStep + 1}
      aria-valuemin={1}
      aria-valuemax={steps.length}
    >
      {steps.map((step, index) => {
        const isCompleted = index < currentStep;
        const isCurrent = index === currentStep;
        const isLast = index === steps.length - 1;

        return (
          <React.Fragment key={index}>
            {/* Dot */}
            <RichTooltip content={step.label} size="compact">
              <div
                className={cn(
                  "w-3 h-3 rounded-full transition-colors",
                  isCompleted || isCurrent
                    ? "bg-violet-500"
                    : "bg-highlight-hover"
                )}
                aria-label={`${step.label}${isCompleted ? ' (completed)' : isCurrent ? ' (current)' : ''}`}
              />
            </RichTooltip>
            {/* Connector line */}
            {!isLast && (
              <div
                className={cn(
                  "w-12 h-0.5 transition-colors",
                  isCompleted
                    ? "bg-violet-500"
                    : "bg-highlight-hover"
                )}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};

export default StepProgressIndicator;
