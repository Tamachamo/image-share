'use client';

import { useState, useEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';

type ImageItem = {
  id: string;
  file: File;
  previewUrl: string;
};

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      resolve(result.split(',')[1]);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function UploadPage() {
  const [items, setItems] = useState<ImageItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [shortUrl, setShortUrl] = useState('');
  const [shortId, setShortId] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hasResultRef = useRef(false);

  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    hasResultRef.current = Boolean(shortUrl);
  }, [shortUrl]);

  useEffect(() => {
    const savedUrl = sessionStorage.getItem('lastGeneratedUrl');
    const savedId = sessionStorage.getItem('lastGeneratedId');
    if (savedUrl && savedId) {
      setShortUrl(savedUrl);
      setShortId(savedId);
    }
  }, []);

  const addFiles = (selectedFiles: File[]) => {
    if (selectedFiles.length === 0) return;

    const newItems: ImageItem[] = selectedFiles.map((file, idx) => ({
      id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    if (hasResultRef.current) {
      setItems((prev) => {
        prev.forEach((it) => URL.revokeObjectURL(it.previewUrl));
        return newItems;
      });
      setShortUrl('');
      setShortId('');
      sessionStorage.removeItem('lastGeneratedUrl');
      sessionStorage.removeItem('lastGeneratedId');
    } else {
      setItems((prev) => [...prev, ...newItems]);
    }
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((it) => it.id !== id);
    });
  };

  const handleMoveItem = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    setItems((prev) => {
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[nextIndex]] = [copy[nextIndex], copy[index]];
      return copy;
    });
  };

  const handleClearAll = () => {
    setItems((prev) => {
      prev.forEach((it) => URL.revokeObjectURL(it.previewUrl));
      return [];
    });
    setShortUrl('');
    setShortId('');
    sessionStorage.removeItem('lastGeneratedUrl');
    sessionStorage.removeItem('lastGeneratedId');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;

      const pastedFiles: File[] = [];
      for (let i = 0; i < clipItems.length; i++) {
        if (clipItems[i].type.indexOf('image') !== -1) {
          const pastedFile = clipItems[i].getAsFile();
          if (pastedFile) {
            const fileName = `pasted_image_${Date.now()}_${i}.png`;
            pastedFiles.push(new File([pastedFile], fileName, { type: pastedFile.type }));
          }
        }
      }

      if (pastedFiles.length > 0) {
        e.preventDefault();
        addFiles(pastedFiles);
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  useEffect(() => {
    const isStandaloneMode =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    setIsStandalone(isStandaloneMode);

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIosDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIosDevice);

    if (!isStandaloneMode && isIosDevice) {
      setShowInstallPrompt(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowInstallPrompt(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setShowInstallPrompt(false);
      }
      setDeferredPrompt(null);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;

    setLoading(true);
    try {
      const uploadedIds: string[] = [];

      for (let i = 0; i < items.length; i++) {
        setProgressText(
          items.length > 1
            ? `アップロード中 (${i + 1}/${items.length})...`
            : 'アップロード中...'
        );
        const base64Data = await fileToBase64(items[i].file);
        const response = await fetch('/api/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            base64: base64Data,
            mimeType: items[i].file.type,
          }),
        });

        const result = await response.json();
        if (!result.shortId) {
          throw new Error(result.error || 'アップロードに失敗しました');
        }
        uploadedIds.push(result.shortId);
      }

      let finalId = uploadedIds[0];

      // 複数枚の場合は1つの共有URLにまとめる
      if (uploadedIds.length > 1) {
        setProgressText('共有URLを作成中...');
        const albumRes = await fetch('/api/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageIds: uploadedIds }),
        });
        const albumResult = await albumRes.json();
        if (!albumResult.shortId) {
          throw new Error(albumResult.error || 'まとめURLの作成に失敗しました');
        }
        finalId = albumResult.shortId;
      }

      const generatedUrl = `${window.location.origin}/${finalId}`;
      setShortUrl(generatedUrl);
      setShortId(finalId);
      sessionStorage.setItem('lastGeneratedUrl', generatedUrl);
      sessionStorage.setItem('lastGeneratedId', finalId);
    } catch (err: any) {
      alert('エラー: ' + (err?.message || '通信エラーが発生しました'));
    } finally {
      setLoading(false);
      setProgressText('');
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col items-center justify-center p-4 pb-24">
      <div className="bg-white p-8 rounded-lg shadow-md w-full max-w-md">
        <h1 className="text-2xl font-bold mb-2 text-center text-gray-800">作戦マップ共有</h1>
        <p className="text-xs text-center text-gray-500 mb-6">
          複数枚まとめて選択・<b>Ctrl+V</b> で連続貼り付けできます
        </p>

        <form onSubmit={handleUpload} className="space-y-4">
          <div className="border-2 border-dashed border-gray-300 rounded-lg p-4 text-center">
            <input
              type="file"
              accept="image/*"
              multiple
              ref={fileInputRef}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  addFiles(Array.from(e.target.files));
                  e.target.value = '';
                }
              }}
              className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
            />

            {items.length > 0 && (
              <div className="mt-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-gray-600">
                    選択中: {items.length}枚
                  </span>
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="text-xs text-red-500 hover:underline font-medium"
                    >
                      すべて解除
                    </button>
                  )}
                </div>

                <div className={`grid gap-3 ${items.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                  {items.map((item, idx) => (
                    <div
                      key={item.id}
                      className="relative border border-gray-200 rounded-lg p-1.5 bg-gray-50 flex flex-col items-center"
                    >
                      {items.length > 1 && (
                        <span className="absolute top-1 left-1 bg-black/70 text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
                          {idx + 1}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        className="absolute -top-2 -right-2 bg-gray-700 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs font-bold shadow hover:bg-red-500 transition-colors z-10"
                        aria-label="画像を削除"
                      >
                        ×
                      </button>

                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.previewUrl}
                        alt={`プレビュー ${idx + 1}`}
                        className={`${items.length === 1 ? 'max-h-48' : 'h-28 w-full object-cover'} rounded`}
                      />

                      {items.length > 1 && (
                        <div className="flex gap-2 mt-1.5">
                          <button
                            type="button"
                            onClick={() => handleMoveItem(idx, -1)}
                            disabled={idx === 0}
                            className="px-2 py-0.5 text-xs bg-white border border-gray-300 rounded hover:bg-gray-100 disabled:opacity-30"
                            aria-label="前へ移動"
                          >
                            ←
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveItem(idx, 1)}
                            disabled={idx === items.length - 1}
                            className="px-2 py-0.5 text-xs bg-white border border-gray-300 rounded hover:bg-gray-100 disabled:opacity-30"
                            aria-label="後ろへ移動"
                          >
                            →
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || items.length === 0}
            className="w-full bg-blue-600 text-white py-2 rounded font-bold hover:bg-blue-700 disabled:bg-gray-400 transition shadow"
          >
            {loading
              ? progressText || 'アップロード中...'
              : items.length > 1
              ? `${items.length}枚まとめてURL化する`
              : 'URL化する'}
          </button>
        </form>

        {shortUrl && shortId && (
          <div className="mt-6 p-4 bg-green-50 border border-green-200 rounded shadow-sm">
            <p className="text-sm font-bold text-green-800 mb-4">✅ 共有用URL</p>

            <div className="flex flex-col items-center mb-4">
              <div className="bg-white p-3 rounded-lg shadow-sm border border-gray-200 mb-2">
                <QRCodeSVG value={shortUrl} size={140} level="M" />
              </div>
              <p className="text-xs text-gray-500">スキャンして共有</p>
            </div>

            <input
              type="text"
              readOnly
              value={shortUrl}
              className="w-full p-2 border rounded text-sm mb-2 font-mono"
              onClick={(e) => {
                e.currentTarget.select();
                navigator.clipboard.writeText(e.currentTarget.value);
              }}
            />
            <p className="text-xs text-center text-gray-500 mb-4">※クリックで自動コピー</p>

            <div className="bg-white/60 rounded p-3 mb-4">
              <p className="text-xs font-bold text-gray-700 mb-2">👀 確認用</p>
              <a
                href={`/preview/${shortId}`}
                className="block text-center text-blue-600 underline text-sm font-bold"
              >
                プレビュー画面を開く（戻るボタンあり）
              </a>
            </div>

            <hr className="border-green-200 mb-3" />
            <p className="text-xs text-green-800 text-center font-medium leading-relaxed">
              💡 別の画像をURL化する場合は、<br />
              この画面のまま「ファイルを選択」するか<br />
              画像をペーストしてください。
            </p>
          </div>
        )}
      </div>

      {showInstallPrompt && !isStandalone && (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 p-4 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)] flex flex-row items-center justify-between gap-4 z-50">
          <div className="text-sm text-gray-700 flex-1">
            <p className="font-bold mb-1">📱 アプリとして追加できます</p>
            {isIOS ? (
              <p className="text-xs leading-relaxed">
                iPhoneの方は、画面下の <b>「共有ボタン(↑)」</b> から<br />
                <b>「ホーム画面に追加」</b> を選択してください。
              </p>
            ) : (
              <p className="text-xs">
                ホーム画面に追加すると、次回からアイコンですぐに起動できます。
              </p>
            )}
          </div>

          {!isIOS && deferredPrompt && (
            <button
              onClick={handleInstallClick}
              className="bg-blue-600 text-white px-4 py-2 rounded-full font-bold text-sm hover:bg-blue-700 whitespace-nowrap shadow-sm transition"
            >
              インストール
            </button>
          )}

          <button
            onClick={() => setShowInstallPrompt(false)}
            className="text-gray-400 hover:text-gray-600 p-2 text-lg"
            aria-label="閉じる"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
