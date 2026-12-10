import React from 'react';
import classNames from 'classnames';
import styles from './BrandLogo.less';

export const BRAND_NAME = 'DZMZ STREAMZ';

type Props = {
    className?: string,
    compact?: boolean,
};

// Text logo that picks up the current theme's accent / action colors.
const BrandLogo = ({ className, compact }: Props) => (
    <div className={classNames(styles['brand-logo'], { [styles['compact']]: compact }, className)} aria-label={BRAND_NAME} role={'img'}>
        <span className={styles['top']} data-text={'DZMZ'}>DZMZ</span>
        <span className={styles['bottom']}>STREAMZ</span>
    </div>
);

export default BrandLogo;
