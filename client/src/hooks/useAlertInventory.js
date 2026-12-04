import { useEffect, useState } from 'react';
import { usePantry } from '../context/PantryContext.jsx';
import { getGlobalItems } from '../services/inventoryApi.js';
import { subscribeRealtime } from '../services/realtime.js';

/**
 * Loads accessible pantry inventory for alert pages with optional pantry filtering and realtime sync.
 */
export function useAlertInventory(pantryId) {
  const { pantries, pantriesLoading, selectedPantry } = usePantry();
  const [pantryFilter, setPantryFilter] = useState(pantryId || 'all');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [inventoryRevision, setInventoryRevision] = useState(0);

  useEffect(() => {
    setPantryFilter(pantryId || 'all');
  }, [pantryId]);

  useEffect(() => {
    if (!pantriesLoading && pantryFilter !== 'all' && !pantries.some(pantry => String(pantry.id) === String(pantryFilter))) {
      setPantryFilter('all');
    }
  }, [pantries, pantriesLoading, pantryFilter]);

  const activePantryId = pantryFilter === 'all' ? '' : pantryFilter;
  const activePantry =
    pantries.find(pantry => String(pantry.id) === String(activePantryId)) ||
    (pantryId && String(selectedPantry?.id) === String(pantryId) ? selectedPantry : null);

  useEffect(() => {
    const events = ['inventory:item-added', 'inventory:item-updated', 'inventory:item-deleted', 'inventory:quantity-updated', 'realtime:status'];
    const cleanups = events.map(event => subscribeRealtime(event, detail => {
      if (event === 'realtime:status' ? detail.connected : (!activePantryId || String(detail.pantryId) === String(activePantryId))) {
        if (event === 'inventory:quantity-updated' && detail.itemId && detail.quantity !== undefined) {
          setItems(previous => previous.map(item => item.id === detail.itemId
            ? { ...item, quantity: detail.quantity, updatedAt: detail.updatedAt || item.updatedAt }
            : item));
        } else {
          setInventoryRevision(previous => previous + 1);
        }
      }
    }));
    return () => cleanups.forEach(cleanup => cleanup());
  }, [activePantryId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getGlobalItems()
      .then(loadedItems => {
        if (active) setItems(loadedItems);
      })
      .catch(requestError => {
        if (active) {
          setItems([]);
          setError(requestError.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [inventoryRevision, pantryId]);

  const visibleItems = activePantryId
    ? items.filter(item => String(item.pantryId) === String(activePantryId))
    : items;

  return {
    pantries,
    pantryFilter,
    setPantryFilter,
    activePantryId,
    activePantry,
    visibleItems,
    setItems,
    loading,
    error,
    setError,
  };
}
