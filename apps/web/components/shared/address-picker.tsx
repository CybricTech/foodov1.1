"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@foodo/ui";
import { Check, Loader2, MapPin, TriangleAlert } from "lucide-react";

/**
 * Google Places address picker.
 *
 * Coordinates are derived from a *picked* place, never typed. Typing into the
 * box invalidates the current selection, so a stale pin can never survive an
 * edited address — the same invariant checkout relies on to keep the
 * wrong-street geocode bug (GD-1331) structurally impossible.
 *
 * Server-proxied via /api/places/* so the Maps key stays server-side and the
 * page ships no Maps SDK.
 */

export interface VerifiedAddress {
  address: string;
  lat: number;
  lng: number;
  placeId: string;
}

export function AddressPicker({
  initialAddress,
  initialLat,
  initialLng,
  initialVerified,
  label = "Address",
  hint,
  disabled,
  onSelect,
  onInvalidate,
}: {
  initialAddress: string | null;
  initialLat: number | null;
  initialLng: number | null;
  /** True when the stored coordinates came from a picked place. */
  initialVerified: boolean;
  label?: string;
  hint?: string;
  disabled?: boolean;
  onSelect: (value: VerifiedAddress) => void;
  /** Fired when the text is edited, clearing any previously picked place. */
  onInvalidate?: () => void;
}) {
  const [input, setInput] = useState(initialAddress ?? "");
  const [predictions, setPredictions] = useState<
    { description: string; placeId: string }[]
  >([]);
  const [showPredictions, setShowPredictions] = useState(false);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState("");

  // The place picked in *this* session. Null means we're still showing
  // whatever was stored, whose trustworthiness is `initialVerified`.
  const [picked, setPicked] = useState<VerifiedAddress | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      abortRef.current?.abort();
    };
  }, []);

  function handleChange(value: string) {
    setInput(value);
    setError("");
    // Editing the text invalidates the picked place and its coordinates.
    setPicked(null);
    onInvalidate?.();

    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (value.trim().length < 3) {
      abortRef.current?.abort();
      setPredictions([]);
      setShowPredictions(false);
      setSearching(false);
      return;
    }

    setSearching(true);
    debounceRef.current = setTimeout(async () => {
      // Cancel any in-flight lookup so an out-of-order response can't
      // overwrite suggestions for newer input.
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await fetch(
          `/api/places/autocomplete?input=${encodeURIComponent(value)}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          setPredictions([]);
          setShowPredictions(false);
          setSearching(false);
          return;
        }
        const data = await res.json();
        const mapped = ((data.suggestions ?? []) as {
          description: string;
          placeId: string;
        }[]).filter((s) => s.description && s.placeId);
        setPredictions(mapped);
        setShowPredictions(mapped.length > 0);
        setSearching(false);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setPredictions([]);
        setShowPredictions(false);
        setSearching(false);
      }
    }, 300);
  }

  async function selectPrediction(description: string, placeId: string) {
    setInput(description);
    setPredictions([]);
    setShowPredictions(false);
    setSearching(false);
    setResolving(true);
    setError("");
    try {
      const res = await fetch(
        `/api/places/resolve?placeId=${encodeURIComponent(placeId)}`
      );
      if (!res.ok) {
        setError("We couldn’t place that address. Choose another one from the list.");
        setResolving(false);
        return;
      }
      const data = (await res.json()) as {
        lat: number;
        lng: number;
        formattedAddress: string | null;
      };
      const value: VerifiedAddress = {
        address: data.formattedAddress ?? description,
        lat: data.lat,
        lng: data.lng,
        placeId,
      };
      setInput(value.address);
      setPicked(value);
      onSelect(value);
    } catch {
      setError("We couldn’t reach the map. Check your connection and try again.");
    }
    setResolving(false);
  }

  const activeLat = picked?.lat ?? initialLat;
  const activeLng = picked?.lng ?? initialLng;
  const isVerified = picked !== null || initialVerified;
  const hasCoords = activeLat !== null && activeLng !== null;
  // Typed over but nothing chosen: the saved address still stands.
  const unchosen = hasCoords && isVerified && input.trim() !== (picked?.address ?? initialAddress ?? "").trim();

  return (
    <div>
      <label className="mb-1.5 block text-[14px] font-medium text-ink-700">
        {label}
      </label>
      <div className="relative">
        <input
          type="text"
          value={input}
          disabled={disabled}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={() => setTimeout(() => setShowPredictions(false), 150)}
          onFocus={() => {
            if (predictions.length > 0) setShowPredictions(true);
          }}
          placeholder="Start typing your street, estate or a landmark"
          autoComplete="off"
          className="h-11 w-full rounded-xl bg-surface px-3 text-[15px] text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-leaf-500 disabled:opacity-60"
        />
        {showPredictions && predictions.length > 0 && (
          <div className="absolute z-50 w-full bg-surface border border-ink-200 rounded-xl shadow-lg mt-1 overflow-hidden">
            {predictions.map((p) => (
              <button
                key={p.placeId}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  void selectPrediction(p.description, p.placeId);
                }}
                className="w-full text-left px-4 py-3 text-sm text-ink-900 hover:bg-ink-50 border-b border-ink-50 last:border-0 cursor-pointer transition-colors"
              >
                <div className="flex items-start gap-2">
                  <MapPin
                    size={13}
                    className="text-ink-400 mt-0.5 flex-shrink-0"
                  />
                  {p.description}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {hint && <p className="mt-1.5 text-[13px] leading-5 text-ink-500">{hint}</p>}

      {searching && (
        <p className="text-xs text-ink-400 mt-1 flex items-center gap-1">
          <Loader2 size={12} className="animate-spin" /> Searching addresses…
        </p>
      )}
      {resolving && (
        <p className="text-xs text-ink-400 mt-1 flex items-center gap-1">
          <Loader2 size={12} className="animate-spin" /> Pinning location…
        </p>
      )}
      {!searching &&
        !resolving &&
        input.trim().length >= 3 &&
        predictions.length === 0 &&
        !isVerified && (
          <p className="text-xs text-ink-400 mt-1">
            No registered places match — try the area, estate or a nearby
            landmark.
          </p>
        )}

      {error && <p className="text-xs text-pepper-600 mt-1">{error}</p>}

      {!searching && !resolving && unchosen && (
        <p className="mt-1.5 text-[13px] leading-5 text-ink-700">Choose an address from the list to change yours.</p>
      )}

      {!searching && !resolving && hasCoords && !unchosen && (
        <div
          className={cn(
            "mt-2 rounded-xl px-3 py-2 flex items-start gap-2",
            isVerified ? "bg-success-50" : "bg-saffron-50"
          )}
        >
          {isVerified ? (
            <Check
              size={13}
              className="text-success-600 mt-0.5 flex-shrink-0"
            />
          ) : (
            <TriangleAlert
              size={13}
              className="text-saffron-600 mt-0.5 flex-shrink-0"
            />
          )}
          <div className="min-w-0">
            <p
              className={cn(
                "text-xs font-medium",
                isVerified ? "text-success-700" : "text-saffron-700"
              )}
            >
              {isVerified ? "Location confirmed" : "Location unconfirmed"}
            </p>
            {!isVerified && <p className="text-xs text-ink-500">Choose your address above to confirm it.</p>}
          </div>
        </div>
      )}

      {!hasCoords && !searching && !resolving && (
        <div className="mt-2 rounded-xl px-3 py-2 bg-saffron-50 flex items-start gap-2">
          <TriangleAlert
            size={13}
            className="text-saffron-600 mt-0.5 flex-shrink-0"
          />
          <div>
            <p className="text-xs font-medium text-saffron-700">
              Location not set
            </p>
            <p className="text-xs text-ink-400">
              Delivery fees fall back to the flat base rate until this is set.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
