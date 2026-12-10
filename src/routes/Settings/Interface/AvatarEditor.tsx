import React, { useCallback, useMemo, useRef, useState } from 'react';
import ModalDialog from 'stremio/components/ModalDialog';
import { renderCrop, type Crop } from 'stremio/common/customAvatar';
import styles from './AvatarEditor.less';

type Props = {
    image: HTMLImageElement,
    // the untouched original (kept for animated GIFs when nothing was adjusted)
    originalDataUrl: string,
    isGif: boolean,
    onSave: (dataUrl: string) => void,
    onCancel: () => void,
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;

const clampCrop = (crop: Crop, image: HTMLImageElement): Crop => {
    const cover = 1 / Math.min(image.naturalWidth, image.naturalHeight);
    // image size relative to the frame (frame = 1)
    const width = image.naturalWidth * cover * crop.zoom;
    const height = image.naturalHeight * cover * crop.zoom;
    const maxX = Math.max(0, (width - 1) / 2);
    const maxY = Math.max(0, (height - 1) / 2);
    return {
        zoom: crop.zoom,
        offsetX: Math.min(maxX, Math.max(-maxX, crop.offsetX)),
        offsetY: Math.min(maxY, Math.max(-maxY, crop.offsetY)),
    };
};

const AvatarEditor = ({ image, originalDataUrl, isGif, onSave, onCancel }: Props) => {
    const frameRef = useRef<HTMLDivElement>(null);
    const dragRef = useRef<{ x: number, y: number, crop: Crop } | null>(null);
    const [crop, setCrop] = useState<Crop>({ zoom: 1, offsetX: 0, offsetY: 0 });
    const [round, setRound] = useState(true);

    const update = useCallback((next: Crop) => setCrop(clampCrop(next, image)), [image]);

    const onPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        dragRef.current = { x: event.clientX, y: event.clientY, crop };
    }, [crop]);

    const onPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        const frame = frameRef.current;
        if (!drag || !frame) return;
        const size = frame.clientWidth;
        update({
            zoom: drag.crop.zoom,
            offsetX: drag.crop.offsetX + (event.clientX - drag.x) / size,
            offsetY: drag.crop.offsetY + (event.clientY - drag.y) / size,
        });
    }, [update]);

    const onPointerUp = useCallback(() => {
        dragRef.current = null;
    }, []);

    const onWheel = useCallback((event: React.WheelEvent<HTMLDivElement>) => {
        const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, crop.zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08)));
        update({ ...crop, zoom });
    }, [crop, update]);

    const onZoomChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        update({ ...crop, zoom: Number(event.target.value) });
    }, [crop, update]);

    const reset = useCallback(() => setCrop({ zoom: 1, offsetX: 0, offsetY: 0 }), []);

    const save = useCallback(() => {
        const untouched = crop.zoom === 1 && crop.offsetX === 0 && crop.offsetY === 0;
        // keep GIFs animated when they are already square-ish and nothing was moved
        if (isGif && untouched && Math.abs(image.naturalWidth - image.naturalHeight) <= 2) {
            onSave(originalDataUrl);
        } else {
            onSave(renderCrop(image, crop));
        }
    }, [crop, image, isGif, originalDataUrl, onSave]);

    const imageStyle = useMemo(() => {
        const cover = 100 / Math.min(image.naturalWidth, image.naturalHeight);
        const width = image.naturalWidth * cover * crop.zoom;
        const height = image.naturalHeight * cover * crop.zoom;
        return {
            width: `${width}%`,
            height: `${height}%`,
            left: `${(100 - width) / 2 + crop.offsetX * 100}%`,
            top: `${(100 - height) / 2 + crop.offsetY * 100}%`,
        };
    }, [image, crop]);

    const buttons = useMemo(() => [
        { label: 'Cancel', props: { onClick: onCancel } },
        { label: 'Save picture', props: { 'data-autofocus': true, onClick: save } },
    ], [onCancel, save]);

    return (
        <ModalDialog title={'Adjust your picture'} buttons={buttons} onCloseRequest={onCancel}>
            <div className={styles['editor']}>
                <div
                    ref={frameRef}
                    className={styles['frame']}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    onWheel={onWheel}
                >
                    <img className={styles['image']} src={image.src} style={imageStyle} alt={''} draggable={false} />
                    <div className={round ? styles['mask-round'] : styles['mask-square']} />
                </div>
                <div className={styles['hint']}>Drag to move · scroll or use the slider to zoom</div>
                <div className={styles['zoom-row']}>
                    <span className={styles['zoom-icon']}>−</span>
                    <input
                        className={styles['zoom']}
                        type={'range'}
                        min={MIN_ZOOM}
                        max={MAX_ZOOM}
                        step={0.01}
                        value={crop.zoom}
                        onChange={onZoomChange}
                        aria-label={'Zoom'}
                    />
                    <span className={styles['zoom-icon']}>+</span>
                </div>
                <div className={styles['options']}>
                    <button type={'button'} className={styles['option']} onClick={reset}>Reset</button>
                    <button type={'button'} className={styles['option']} onClick={() => setRound(!round)}>
                        {round ? 'Show square' : 'Show circle'}
                    </button>
                </div>
            </div>
        </ModalDialog>
    );
};

export default AvatarEditor;
