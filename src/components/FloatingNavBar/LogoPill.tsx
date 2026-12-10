// Copyright (C) 2017-2026 Smart code 203358507

import React, { memo } from 'react';
import classnames from 'classnames';
import { useTranslation } from 'react-i18next';
import { default as Icon } from '@stremio/stremio-icons/react';
import { useGoBack } from 'stremio-router';
import Button from 'stremio/components/Button';
import BrandLogo, { BRAND_NAME } from 'stremio/components/BrandLogo';
import styles from './FloatingNavBar.less';


type Props = {
    backButton?: boolean;
};

const LogoPill = memo(({ backButton }: Props) => {
    const { t } = useTranslation();
    const onBack = useGoBack();

    if (backButton) {
        return (
            <Button className={classnames(styles['round'], styles['brand'])} aria-label={t('BACK')} tabIndex={-1} onClick={onBack}>
                <Icon className={styles['icon']} name={'chevron-back'} />
            </Button>
        );
    }

    return (
        <Button className={classnames(styles['brand'], styles['brand-text'])} href={'#/'} aria-label={BRAND_NAME} tabIndex={-1}>
            <BrandLogo compact={true} />
        </Button>
    );
});

LogoPill.displayName = 'LogoPill';

export default LogoPill;
