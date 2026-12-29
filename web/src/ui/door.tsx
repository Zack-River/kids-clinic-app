import type { ReactNode } from 'react';
import { LanguageSwitch } from '../lib/language.tsx';
import { Giraffe } from './giraffe.tsx';

/** A page for someone who is not signed in yet: the picture on one side, the form on the other. */
export const Door = ({ children }: { children: ReactNode }) => (
  <div className="poster-page">
    <div className="poster">
      <Giraffe />
    </div>
    <main className="door">
      <div className="door-top">
        <LanguageSwitch />
      </div>
      {children}
    </main>
  </div>
);
