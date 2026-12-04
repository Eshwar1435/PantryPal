import { useState } from 'react';
import { CalendarClock, CircleCheck, Edit3, Trash2 } from 'lucide-react';
import { useParams } from 'react-router-dom';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useAlertInventory } from '../hooks/useAlertInventory.js';
import { deletePantryItem, updatePantryItem } from '../services/inventoryApi.js';
import { daysUntilExpiry, formatExpiryDate, getLocalDateKey, validateExpiryDateInput } from '../utils/inventoryDates.js';

export default function ExpiryAlerts() {
  const { pantryId } = useParams();
  const { user } = useAuth();
  const {
    pantries,
    pantryFilter,
    setPantryFilter,
    activePantryId,
    activePantry,
    visibleItems,
    setItems,
    loading: inventoryLoading,
    error: inventoryError,
  } = useAlertInventory(pantryId);

  const [editingItem, setEditingItem] = useState(null);
  const [editForm, setEditForm] = useState({ quantity: 0, hasExpiry: true, expiryDate: '' });
  const [editError, setEditError] = useState('');
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [feedback, setFeedback] = useState('');

  const userId = String(user?.id || user?._id || '');
  const isItemOwner = item => {
    const itemPantry = pantries.find(pantry => String(pantry.id) === String(item.pantryId));
    const ownerId = item.pantryOwnerId || itemPantry?.ownerId;
    return Boolean(userId && ownerId && String(ownerId) === userId);
  };

  const expired = visibleItems.filter(item => {
    const days = daysUntilExpiry(item.expiryDate);
    return days !== null && days < 0;
  });
  const soon = visibleItems.filter(item => {
    const days = daysUntilExpiry(item.expiryDate);
    return days !== null && days >= 0 && days <= 7;
  });
  const safe = visibleItems.filter(item => {
    const days = daysUntilExpiry(item.expiryDate);
    return days !== null && days > 7;
  });
  const sections = [
    { title: 'Expired', items: expired, tone: 'expired' },
    { title: 'Expiring soon', items: soon, tone: 'soon' },
    { title: 'Safe items', items: safe, tone: 'safe' },
  ];

  const openEdit = item => {
    setEditingItem(item);
    setEditForm({
      quantity: item.quantity,
      hasExpiry: Boolean(item.expiryDate),
      expiryDate: item.expiryDate || '',
    });
    setEditError('');
    setActionError('');
    setFeedback('');
  };

  const saveEdit = async event => {
    event.preventDefault();
    if (!editingItem || saving) return;

    const quantity = Number(editForm.quantity);
    if (!Number.isFinite(quantity) || quantity < 0) {
      setEditError('Quantity must be a non-negative number.');
      return;
    }
    const expiryError = validateExpiryDateInput(editForm.hasExpiry, editForm.expiryDate, editingItem.expiryDate);
    if (expiryError) {
      setEditError(expiryError);
      return;
    }

    setSaving(true);
    setEditError('');
    try {
      const updatedItem = await updatePantryItem(editingItem.id, {
        quantity,
        expiryDate: editForm.hasExpiry ? editForm.expiryDate : null,
      });
      setItems(previous => previous.map(item => (
        item.id === editingItem.id ? { ...item, ...updatedItem } : item
      )));
      setFeedback(`Updated "${editingItem.name}" successfully.`);
      setEditingItem(null);
    } catch (requestError) {
      setEditError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    setActionError('');
    setFeedback('');
    try {
      await deletePantryItem(pendingDelete.id);
      setItems(previous => previous.filter(item => item.id !== pendingDelete.id));
      setFeedback(`Deleted "${pendingDelete.name}" successfully.`);
      setPendingDelete(null);
    } catch (requestError) {
      setActionError(requestError.message);
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{activePantryId ? activePantry?.name || 'Food freshness' : 'All accessible pantries'}</p>
          <h1>Expiry Alerts</h1>
          <p>Review items before they expire.</p>
        </div>
        <select className="pantry-filter-select" aria-label="Filter by pantry" value={pantryFilter} onChange={event => setPantryFilter(event.target.value)}>
          <option value="all">All pantries</option>
          {pantries.map(pantry => <option key={pantry.id} value={pantry.id}>{pantry.name}</option>)}
        </select>
      </div>
      {(actionError || feedback) && (
        <div className={actionError ? 'form-error' : 'form-success'}>{actionError || feedback}</div>
      )}
      {inventoryLoading ? <div className="empty-state"><p>Loading inventory...</p></div> : inventoryError ? <div className="form-error">{inventoryError}</div> : (
        <>
          <div className="expiry-summary">
            <div><span className="summary-dot red" /><strong>{expired.length}</strong><small>Expired</small></div>
            <div><span className="summary-dot amber" /><strong>{soon.length}</strong><small>Expiring soon</small></div>
            <div><span className="summary-dot green" /><strong>{safe.length}</strong><small>Safe</small></div>
          </div>
          {sections.map(section => {
            const hasOwnedInSection = section.items.some(isItemOwner);
            return (
              <section className="panel expiry-section" key={section.title}>
                <div className="panel-heading">
                  <div><h2>{section.title}</h2><p>{section.items.length} items</p></div>
                  <CalendarClock size={20} />
                </div>
                {section.items.length ? (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>Pantry</th>
                          <th>Quantity</th>
                          <th>Expiry date</th>
                          <th>Status</th>
                          {hasOwnedInSection && <th>Actions</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {section.items.map(item => {
                          const owned = isItemOwner(item);
                          return (
                            <tr key={item.id}>
                              <td><strong>{item.name}</strong></td>
                              <td>{item.pantryName || 'Unavailable pantry'}</td>
                              <td>{item.quantity} {item.unit}</td>
                              <td>{formatExpiryDate(item.expiryDate)}</td>
                              <td><span className={`status ${section.tone}`}>{section.title}</span></td>
                              {hasOwnedInSection && (
                                <td>
                                  {owned ? (
                                    <div className="row-actions">
                                      <button
                                        type="button"
                                        className="icon-button"
                                        onClick={() => openEdit(item)}
                                        aria-label={`Edit ${item.name}`}
                                        title="Update expiry date or quantity"
                                      >
                                        <Edit3 size={17} />
                                      </button>
                                      <button
                                        type="button"
                                        className="icon-button danger"
                                        onClick={() => { setActionError(''); setFeedback(''); setPendingDelete(item); }}
                                        aria-label={`Delete ${item.name}`}
                                        title="Delete item"
                                      >
                                        <Trash2 size={17} />
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="expiry-readonly-note">View only</span>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : <div className="mini-empty"><CircleCheck size={18} /> No {section.title.toLowerCase()} items</div>}
              </section>
            );
          })}
        </>
      )}
      {editingItem && (
        <div className="modal-backdrop" onMouseDown={event => !saving && event.target === event.currentTarget && setEditingItem(null)}>
          <form className="modal small-modal" onSubmit={saveEdit} noValidate>
            <div className="modal-heading">
              <div>
                <h2>Update item</h2>
                <p>{editingItem.name} · {editingItem.pantryName || 'Pantry'}</p>
              </div>
              <button type="button" className="icon-button" aria-label="Close" onClick={() => !saving && setEditingItem(null)} disabled={saving}>×</button>
            </div>
            {editError && <div className="form-error">{editError}</div>}
            <div className="form-grid single">
              <label>
                Quantity ({editingItem.unit})
                <input
                  type="number"
                  min="0"
                  value={editForm.quantity}
                  onChange={event => setEditForm({ ...editForm, quantity: event.target.value })}
                  disabled={saving}
                />
              </label>
              <label className="expiry-toggle">
                <input
                  type="checkbox"
                  checked={editForm.hasExpiry}
                  onChange={event => setEditForm({ ...editForm, hasExpiry: event.target.checked })}
                  disabled={saving}
                />
                This item has an expiry date
              </label>
              {editForm.hasExpiry && (
                <label>
                  Expiry date
                  <input
                    type="date"
                    min={getLocalDateKey()}
                    value={editForm.expiryDate}
                    onChange={event => setEditForm({ ...editForm, expiryDate: event.target.value })}
                    disabled={saving}
                  />
                </label>
              )}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn secondary" onClick={() => setEditingItem(null)} disabled={saving}>Cancel</button>
              <button className="btn" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save changes'}</button>
            </div>
          </form>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete inventory item?"
        itemName={pendingDelete?.name || ''}
        message="This will permanently remove the item from its pantry."
        busy={deleting}
        onCancel={() => !deleting && setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
