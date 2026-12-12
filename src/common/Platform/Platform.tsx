import React, { createContext, useContext } from 'react';
import { name, isMobile } from './device';
import useShell from './shell/useShell';
import { openLink } from '../noLeavingPage';

interface PlatformContext {
    name: string;
    isMobile: boolean;
    shell: Shell;
    openExternal: (url: string) => void;
}

const PlatformContext = createContext<PlatformContext>({} as PlatformContext);

type Props = {
    children: JSX.Element;
};

const PlatformProvider = ({ children }: Props) => {
    const shell = useShell();

    const openExternal = (url: string) => {
        try {
            // opens the site straight away (no "you are leaving Stremio" page); only web links
            const { protocol } = new URL(url);
            if (protocol !== 'https:' && protocol !== 'http:') return;
            openLink(url);
        } catch (e) {
            console.error('Failed to parse external url:', e);
        }
    };

    return (
        <PlatformContext.Provider value={{ openExternal, shell, name, isMobile }}>
            {children}
        </PlatformContext.Provider>
    );
};

const usePlatform = () => {
    return useContext(PlatformContext);
};

export {
    PlatformProvider,
    usePlatform
};
