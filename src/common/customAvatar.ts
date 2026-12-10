import { useSyncExternalStore } from 'react';

// A profile picture chosen from the user's own files.
// Stored as a data URL in localStorage on this device only.

const STORAGE_KEY = 'dzmz-custom-avatar';
const CHANGE_EVENT = 'dzmz-custom-avatar-change';
const MAX_SIZE = 320;
// animated GIFs are kept as-is (resizing would freeze them) if they are small enough
const MAX_GIF_BYTES = 1.5 * 1024 * 1024;

export const getCustomAvatar = (): string | null => {
    try {
        return localStorage.getItem(STORAGE_KEY);
    } catch {
        return null;
    }
};

const notify = () => window.dispatchEvent(new Event(CHANGE_EVENT));

export const clearCustomAvatar = () => {
    try {
        localStorage.removeItem(STORAGE_KEY);
    } catch {
        // ignore
    }
    notify();
};

export const saveCustomAvatar = (dataUrl: string) => {
    try {
        localStorage.setItem(STORAGE_KEY, dataUrl);
    } catch {
        throw new Error('That image is too big to save. Try a smaller one.');
    }
    notify();
};

export type Crop = {
    // 1 = image just covers the square; bigger = zoomed in
    zoom: number,
    // offset of the image center from the frame center, as a fraction of the frame size
    offsetX: number,
    offsetY: number,
};

// Renders the visible part of the editor frame to a square image.
export const renderCrop = (image: HTMLImageElement, crop: Crop, size = MAX_SIZE * 1.6) => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not process that image');
    const cover = size / Math.min(image.naturalWidth, image.naturalHeight);
    const width = image.naturalWidth * cover * crop.zoom;
    const height = image.naturalHeight * cover * crop.zoom;
    const x = (size - width) / 2 + crop.offsetX * size;
    const y = (size - height) / 2 + crop.offsetY * size;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, x, y, width, height);
    return canvas.toDataURL('image/jpeg', 0.9);
};

export const readImageFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
        throw new Error('Please choose an image file');
    }
    const dataUrl = await readAsDataUrl(file);
    const image = await loadImage(dataUrl);
    return { dataUrl, image };
};

const readAsDataUrl = (file: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
});

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not read that image'));
    image.src = src;
});

// Center-crops to a square and scales down so it fits comfortably in storage.
export const setCustomAvatarFromFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
        throw new Error('Please choose an image file');
    }

    const original = await readAsDataUrl(file);
    let result = original;

    if (!(file.type === 'image/gif' && file.size <= MAX_GIF_BYTES)) {
        const image = await loadImage(original);
        const side = Math.min(image.naturalWidth, image.naturalHeight);
        const size = Math.min(MAX_SIZE, side);
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Could not process that image');
        context.imageSmoothingQuality = 'high';
        context.drawImage(
            image,
            (image.naturalWidth - side) / 2,
            (image.naturalHeight - side) / 2,
            side,
            side,
            0,
            0,
            size,
            size,
        );
        result = canvas.toDataURL(file.type === 'image/png' || file.type === 'image/webp' ? 'image/png' : 'image/jpeg', 0.9);
    }

    try {
        localStorage.setItem(STORAGE_KEY, result);
    } catch {
        throw new Error('That image is too big to save. Try a smaller one.');
    }
    notify();
};

const subscribe = (callback: () => void) => {
    window.addEventListener(CHANGE_EVENT, callback);
    window.addEventListener('storage', callback);
    return () => {
        window.removeEventListener(CHANGE_EVENT, callback);
        window.removeEventListener('storage', callback);
    };
};

export const useCustomAvatar = () => useSyncExternalStore(subscribe, getCustomAvatar, () => null);
