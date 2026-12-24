// FireWoodFlow Drive Edition - Dashboard Logic
// Diese Version speichert ALLE Daten lokal (localStorage) und synchronisiert
// optional mit Google Drive (siehe drive-sync.js). Kein Supabase, kein Login.

const { createApp } = Vue;

// ScheduleDriveSync: pusht lokale Änderungen (entprellt) nach Google Drive
let driveSyncTimer = null;
function scheduleDriveSync() {
    try {
        localStorage.setItem('firewoodflow_last_changed', new Date().toISOString());
    } catch (e) { /* egal */ }
    if (typeof DriveSync === 'undefined') return;
    if (driveSyncTimer) clearTimeout(driveSyncTimer);
    driveSyncTimer = setTimeout(async () => {
        try {
            const result = await DriveSync.pushIfConnected();
            if (result) console.log('✓ Änderungen zu Google Drive synchronisiert');
        } catch (e) {
            console.warn('Drive-Sync fehlgeschlagen:', e);
        }
    }, 3000);
}

// ========== RUNDRUF (WhatsApp-Werbung nur mit Einwilligung) ==========
// Einwilligungs-Nachricht: fragt ausdrücklich um Erlaubnis für Werbe-Nachrichten
// per WhatsApp (§ 7 Abs. 2 UWG, Art. 6 Abs. 1 lit. a DSGVO) und kündigt Widerruf an.
const DEFAULT_BROADCAST_CONSENT_TEMPLATE = `Hallo {customer_name},

{company_name} möchte Ihnen ab und zu per WhatsApp Neuigkeiten rund ums Brennholz schicken – zum Beispiel zum Saisonstart, wenn wir frische Ware haben oder wenn es ein Angebot gibt.

Darf ich Ihnen solche Nachrichten an Ihre Nummer senden? Das ist freiwillig: Wenn Sie nicht möchten, ändert sich an Ihren Bestellungen nichts.

Wenn Sie einverstanden sind, antworten Sie bitte einfach mit „JA“. Ihre Antwort speichern wir mit Datum als Nachweis Ihrer Einwilligung. Sie können die Einwilligung jederzeit widerrufen – antworten Sie dazu einfach mit „STOP“ oder sagen Sie uns kurz Bescheid. Ihre Nummer nutzen wir nur für diesen Zweck und geben sie nicht an Dritte weiter.

Vielen Dank und viele Grüße
{company_name}`;

// Beispieltext für den Rundruf selbst (Saisonstart) – wird nur per Knopf eingesetzt.
const DEFAULT_BROADCAST_MESSAGE_TEMPLATE = `Hallo {customer_name},

die Brennholzsaison startet! Ab sofort haben wir wieder frische Ware da – ofentrockenes Buchenholz in 25, 33 und 50 cm, solange der Vorrat reicht.

Schreiben Sie uns gerne, wenn Sie eine Lieferung wünschen oder abholen möchten.

Zum Abbestellen dieser Nachrichten antworten Sie einfach mit „STOP“.

Viele Grüße
{company_name}`;

const BROADCAST_OPT_OUT_LINE = 'Zum Abbestellen dieser Nachrichten antworten Sie einfach mit „STOP“.';

function emptyCustomer() {
    return {
        name: '', address: '', phone: '', email: '', notes: '', deliveryCosts: 0,
        preferredStorageLocationIndex: '', preferredLogLength: '', discountAmount: 0, discountType: 'fixed',
        broadcastConsent: false, broadcastConsentAt: '', broadcastConsentMethod: '', broadcastConsentNote: '',
        broadcastConsentRequestedAt: '', broadcastConsentRevokedAt: '', broadcastLastSentAt: ''
    };
}

function emptyOrder() {
    return {
        customerId: '', customerName: '', customerAddress: '', deliveryAddress: '', items: [],
        fulfillmentMethod: 'delivery',
        subtotal: 0, deliveryCosts: 0, discount: 0, discountPerSrm: 0, total: 0,
        paymentMethod: 'bar', paymentStatus: 'offen', deliveryDate: '', deliveryTime: '',
        status: 'neu', notes: '', storageLocationIndex: ''
    };
}

const STORAGE_LOCATION_BADGE_COLORS = [
    ['#6D4C41', '#8D6E63'],
    ['#1565C0', '#1976D2'],
    ['#2E7D32', '#388E3C'],
    ['#6A1B9A', '#7B1FA2'],
    ['#C62828', '#D32F2F'],
    ['#BF360C', '#D84315'],
    ['#00695C', '#00796B'],
    ['#AD1457', '#C2185B'],
    ['#37474F', '#455A64'],
    ['#827717', '#9E9D24']
];

function emptyNewProduct() {
    return {
        name: '',
        productType: 'Brennholz',
        quantity: 0,
        unit: 'FM',
        woodType: '',
        logLength: 100,
        dryness: 'frisch',
        price: 0,
        totalPrice: 0,
        priceInputMode: 'unit',
        quantitySplits: {},
        priceLengths: {},
        storageLocationIndex: '',
        purchaseDate: new Date().toISOString().split('T')[0],
        notes: ''
    };
}

const CustomerOrderPreferences = {
    props: ['customer', 'logLengths'],
    template: '#customer-order-preferences'
};

createApp({
    components: { CustomerOrderPreferences },
    data() {
        return {
            currentView: 'dashboard',
            reportTab: 'bestand',
            reportUnit: 'RM',
            action: null,
            
            // User Daten
            userEmail: '',
            
            // Google Drive Sync (UI-State)
            driveClientIdInput: '',
            driveConfigured: false,
            driveConnected: false,
            driveEmail: '',
            driveStatusMessage: '',
            
            // Firmen-Daten
            companyName: 'FireWoodFlow',
            companyLogo: null,
            companyAddress: '',
            costPerKm: 1.50,
            roundingMode: 'exact',
            whatsappConfirmationTemplate: `Hallo {customer_name},\n\nvielen Dank für Ihre Bestellung bei {company_name}!\n\n📦 **Bestellübersicht**:\n{items}\n\n💰 **Gesamtsumme**: {total} (inkl. {delivery_costs} Lieferkosten)\n\n📅 **Lieferdatum**: {delivery_date}\n📍 **Lieferadresse**: {delivery_address}\n\nBei Fragen antworten Sie einfach auf diese Nachricht.\n\nMit freundlichen Grüßen,\nIhr {company_name} Team`,
            
            // Inventar-Einstellungen
            inventorySettings: {
                warnschwelleRM: 10,
                woodTypes: ['Buche', 'Eiche', 'Birke', 'Fichte', 'Kiefer', 'Esche', 'Ahorn', 'Gemischt'],
                productTypes: ['Brennholz', 'Anzündholz'],
                drynessLevels: [
                    { key: 'frisch', label: 'Frisch (< 1 Jahr)' },
                    { key: 'lufttrocken', label: 'Lufttrocken (1-2 Jahre)' },
                    { key: 'ofentrocken', label: 'Ofentrocken' }
                ],
                logLengths: [25, 33, 50, 100]
            },
            
            // Inventar Daten
            inventoryCount: 0,
            totalValue: 0,
            products: [],
            searchQuery: '',
            showAddProduct: false,
            showEditProduct: false,
            editingProduct: null,
            newProduct: emptyNewProduct(),
            
        detailProduct: null,
        showProductDetails: false,
        customerCount: 0,
            customers: [],
            expandedCustomerId: null,
            showCustomerContact: false,
            showAddCustomer: false,
            showAddCustomerFromOrder: false,
            showEditCustomer: false,
            editingCustomer: null,
            showDeliveryModal: false,
            selectedCustomer: null,
            
            // Customer Details Modal (neu)
            showCustomerDetailsModal: false,
            customerOrdersFilter: 'all',
            
            // Reminder & WhatsApp Settings
            reminderSettings: {
                enabled: false,
                daysBeforeReminder: 30, // Tage vor erwarteter Bestellung
                viaWhatsApp: true,
                customMessage: ''
            },
            
            loadingDistance: false,
            distanceError: '',
            distanceResult: null,
            newCustomer: emptyCustomer(),
            
            // Stats
            todayOrders: [],
            
            // Delivery Planning
            currentWeekStart: null,
            selectedDay: null,
            
            // Revenue Dashboard
            revenuePeriod: 'month',
            showAddExpense: false,
            expenses: [],
            newExpense: {
                amount: '',
                category: 'fuel',
                description: '',
                date: '',
                notes: '',
                storageLocationIndex: ''
            },
            selectedStorageLocation: null, // null = alle Lager, 0 = Lager 1, 1 = Lager 2, etc.
            
            // Storage Locations (Lagerplätze)
            storageLocations: [],
            defaultStorageLocationIndex: '',
            
            // Bestellungen
            orders: [],
            ordersCount: 0,
            showAddOrder: false,
            showEditOrder: false,
            editingOrder: null,
            newOrderItemQuantity: 1,
            editOrderItemQuantity: 1,
            newOrderItemUnit: 'RM',
            editOrderItemUnit: 'RM',
            newOrderItemLogLength: 100,
            editOrderItemLogLength: 100,
            
            // Reservierungen (Menge blockieren, Bestellung erfolgt später)
            reservations: [],
            showAddReservation: false,
            newReservation: {
                productId: '',
                customerId: '',
                customerName: '',
                quantity: 1,
                unit: 'RM',
                logLength: '',
                items: [],
                note: '',
                reminderAt: ''
            },
            pendingConvertReservationId: null,
            editingReservationId: null,

            // Warteliste (Kundenwünsche für nicht vorrätige Ware)
            waitlist: [],
            showAddWaitlist: false,
            editingWaitlistId: null,
            waitlistFilter: 'offen',
            newWaitlist: {
                customerId: '',
                customerName: '',
                phone: '',
                productId: '',
                productName: '',
                quantity: 1,
                unit: 'RM',
                note: ''
            },

            // Rundruf (WhatsApp-Werbung nur an Kunden mit Einwilligung)
            broadcastMessage: '',
            broadcastConsentTemplate: DEFAULT_BROADCAST_CONSENT_TEMPLATE,
            broadcastSelectedIds: [],
            broadcastQueue: [],
            broadcastQueueIndex: 0,

            // In-App-Erinnerungen (Reservierungen)
            currentTime: Date.now(),
            reminderTimer: null,
            showReservationReminderModal: false,
            reminderReservationId: null,
            reminderInput: '',
            
            // Scheitlängen-Aufteilung
            selectedLogLengthForSplit: '',
            
            newOrder: emptyOrder(),
            orderStatusFilter: 'alle',
            
            // Quick Order (Schnellbestellung)
            showQuickOrderModal: false,
            quickOrderStep: 1,
            selectedQuickOrderCustomer: null,
            quickOrderCustomers: [],
            lastOrderForCustomer: null,
            quickOrderData: {
                customerId: '',
                customerName: '',
                customerAddress: '',
                deliveryAddress: '',
                items: [],
                subtotal: 0,
                deliveryCosts: 0,
                total: 0,
                paymentMethod: 'bar',
                paymentStatus: 'offen',
                deliveryDate: '',
                deliveryTime: '',
                status: 'neu',
                notes: ''
            }
        };
    },

    computed: {
        filteredProducts() {
            if (!this.searchQuery) return this.products;
            const query = this.searchQuery.toLowerCase();
            return this.products.filter(p =>
                p.name.toLowerCase().includes(query) ||
                (p.woodType || '').toLowerCase().includes(query)
            );
        },

        detailSalesHistory() {
            if (!this.detailProduct || !this.detailProduct.id) return [];
            const sales = [];
            this.orders.forEach(o => {
                if (o.status === 'storniert') return;
                (o.items || []).forEach((item, idx) => {
                    if (item.productId !== this.detailProduct.id) return;
                    sales.push({
                        key: (o.id || o.orderNumber || idx) + '-' + idx,
                        customerName: o.customerName || o.customer_name || 'Unbekannt',
                        date: o.deliveryDate || o.delivery_date || o.created_at,
                        quantity: item.quantity,
                        unit: item.unit,
                        logLength: item.logLength || item.log_length || null,
                        pricePerUnit: item.pricePerUnit || item.price_per_unit || 0,
                        total: item.total !== undefined ? item.total : (item.quantity * (item.pricePerUnit || 0))
                    });
                });
            });
            // Neueste Lieferung zuerst
            return sales.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        },

        filteredCustomers() {
            if (!this.searchQuery) return this.customers;
            const query = this.searchQuery.toLowerCase();
            return this.customers.filter(c => 
                c.name.toLowerCase().includes(query) ||
                (c.email && c.email.toLowerCase().includes(query))
            );
        },

        deliveryFromAddress() {
            const preferred = this.validStorageLocationIndex(this.selectedCustomer?.preferredStorageLocationIndex);
            const fallback = this.defaultOrderStorageLocation();
            return this.storageLocations[preferred]?.address?.trim()
                || this.storageLocations[fallback]?.address?.trim()
                || this.companyAddress?.trim()
                || '';
        },

        deliveryCost() {
            if (!this.distanceResult) return 0;
            const rawCost = this.distanceResult.distance * this.costPerKm;
            return this.roundDeliveryCost(rawCost);
        },

        filteredOrders() {
            if (this.orderStatusFilter === 'alle') return this.orders;
            return this.orders.filter(o => o.status === this.orderStatusFilter);
        },

        nextOrder() {
            // Finde den nächsten ausstehenden Auftrag basierend auf Lieferdatum und -zeit
            const pendingOrders = this.orders.filter(o => {
                const status = o.status || '';
                return status !== 'abgeschlossen' && status !== 'storniert' && o.deliveryDate;
            });

            if (pendingOrders.length === 0) return null;

            // Sortiere nach Datum und Zeit
            pendingOrders.sort((a, b) => {
                const dateA = new Date(a.deliveryDate + 'T' + (a.deliveryTime || '00:00'));
                const dateB = new Date(b.deliveryDate + 'T' + (b.deliveryTime || '00:00'));
                return dateA - dateB;
            });

            return pendingOrders[0];
        },

        // Delivery Planning Computed
        weekDays() {
            // Array der 7 Tage der aktuellen Woche
            const days = [];
            for (let i = 0; i < 7; i++) {
                const date = new Date(this.currentWeekStart);
                date.setDate(date.getDate() + i);
                
                const dateStr = date.toISOString().split('T')[0];
                const dayOrders = this.orders.filter(o => !this.isPickup(o) && o.deliveryDate === dateStr);
                
                days.push({
                    date: dateStr,
                    dayName: date.toLocaleDateString('de-DE', { weekday: 'short' }),
                    dayNumber: date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }),
                    orderCount: dayOrders.length,
                    totalDistance: dayOrders.reduce((sum, o) => sum + (o.distance || 0), 0)
                });
            }
            return days;
        },

        selectedDayOrders() {
            if (!this.selectedDay) return [];
            return this.orders.filter(o => !this.isPickup(o) && o.deliveryDate === this.selectedDay);
        },

        // Revenue Dashboard Computed
        periodOrders() {
            const now = new Date();
            let startDate = null;
            
            switch(this.revenuePeriod) {
                case 'today':
                    startDate = now.toISOString().split('T')[0];
                    break;
                case 'week':
                    const day = now.getDay();
                    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
                    const monday = new Date(now.setDate(diff));
                    startDate = monday.toISOString().split('T')[0];
                    break;
                case 'month':
                    startDate = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
                    break;
                case 'year':
                    startDate = new Date(now.getFullYear(), 0, 1).toISOString().split('T')[0];
                    break;
                case 'all':
                default:
                    startDate = '2000-01-01';
            }
            
            return this.orders.filter(o => o.deliveryDate >= startDate && o.status !== 'storniert');
        },

        // Filter orders by selected storage location
        filteredPeriodOrders() {
            if (this.selectedStorageLocation === null) {
                return this.periodOrders;
            }
            return this.periodOrders.filter(o => {
                const orderLoc = o.storageLocationIndex !== undefined ? o.storageLocationIndex : 0;
                return orderLoc === this.selectedStorageLocation;
            });
        },

        periodRevenue() {
            return this.filteredPeriodOrders.reduce((sum, o) => sum + (parseFloat(o.total) || 0), 0);
        },

        periodOrderCount() {
            return this.filteredPeriodOrders.length;
        },

        // Filter expenses by selected storage location
        filteredPeriodExpensesData() {
            const now = new Date();
            let startDate = null;
            
            switch(this.revenuePeriod) {
                case 'today':
                    startDate = now.toISOString().split('T')[0];
                    break;
                case 'week':
                    const day = now.getDay();
                    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
                    const monday = new Date(now.setDate(diff));
                    startDate = monday.toISOString().split('T')[0];
                    break;
                case 'month':
                    startDate = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
                    break;
                case 'year':
                    startDate = new Date(now.getFullYear(), 0, 1).toISOString().split('T')[0];
                    break;
                case 'all':
                default:
                    startDate = '2000-01-01';
            }
            
            let filtered = this.expenses.filter(e => e.date >= startDate);
            
            if (this.selectedStorageLocation !== null) {
                filtered = filtered.filter(e => {
                    // Beide Varianten prüfen: camelCase und snake_case
                    const expenseLoc = e.storageLocationIndex !== undefined ? e.storageLocationIndex : 
                                       e.storage_location_index !== undefined ? e.storage_location_index : null;
                    return expenseLoc === this.selectedStorageLocation;
                });
            }
            
            return filtered;
        },

        periodExpenses() {
            return this.filteredPeriodExpensesData.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
        },

        periodExpenseCount() {
            return this.filteredPeriodExpensesData.length;
        },

        periodProfit() {
            return this.periodRevenue - this.periodExpenses - this.periodInventoryCost;
        },

        periodInventoryCost() {
            // Berechnet die Wareneinsatzkosten (Einkaufspreis der verkauften Produkte)
            const toRM = {
                'FM': 1.42,
                'RM': 1,
                'SRM': 1 / 1.42
            };
            
            let totalCost = 0;
            
            this.filteredPeriodOrders.forEach(order => {
                if (order.items) {
                    order.items.forEach(item => {
                        const product = this.products.find(p => p.id === item.productId);
                        if (product) {
                            // Verkaufte Menge in Produkteinheit umrechnen
                            const quantityInProductUnit = (parseFloat(item.quantity) || 0) * toRM[item.unit] / toRM[product.unit];
                            // Mit Einkaufspreis multiplizieren
                            totalCost += quantityInProductUnit * (parseFloat(product.price) || 0);
                        }
                    });
                }
            });
            
            return totalCost;
        },

        periodInventoryCostCount() {
            // Anzahl der verkauften Produkte mit Wareneinsatz
            let count = 0;
            this.filteredPeriodOrders.forEach(order => {
                if (order.items) {
                    count += order.items.length;
                }
            });
            return count;
        },

        profitMargin() {
            if (this.periodRevenue === 0) return 0;
            return (this.periodProfit / this.periodRevenue) * 100;
        },

        avgOrderValue() {
            if (this.periodOrderCount === 0) return 0;
            return this.periodRevenue / this.periodOrderCount;
        },

        // Letzte Aktivitäten – zeigt die 10 neuesten Ereignisse
        recentActivities() {
            const activities = [];
            
            // 1. Bestellungen (Statusänderungen & neue Bestellungen)
            this.orders.forEach(order => {
                // Neue Bestellung erstellt
                if (order.createdAt) {
                    activities.push({
                        type: 'order_created',
                        title: 'Bestellung erstellt',
                        description: `${order.orderNumber || 'Bestellung'} von ${order.customerName}`,
                        date: order.createdAt,
                        icon: '📦',
                        color: '#4CAF50'
                    });
                }
                
                // Statusänderung (wenn statusUpdatedAt vorhanden)
                if (order.status && order.statusUpdatedAt) {
                    activities.push({
                        type: 'status_changed',
                        title: `Status: ${this.getStatusLabel(order.status)}`,
                        description: `${order.orderNumber || 'Bestellung'} von ${order.customerName}`,
                        date: order.statusUpdatedAt,
                        icon: '🔄',
                        color: '#2196F3'
                    });
                }
            });
            
            // 2. Neue Kunden
            this.customers.forEach(customer => {
                if (customer.createdAt) {
                    activities.push({
                        type: 'customer_added',
                        title: 'Neuer Kunde',
                        description: customer.name,
                        date: customer.createdAt,
                        icon: '👤',
                        color: '#FF9800'
                    });
                }
            });
            
            // 3. Neue Produkte
            this.products.forEach(product => {
                if (product.createdAt || product.purchaseDate) {
                    activities.push({
                        type: 'product_added',
                        title: 'Produkt ins Lager aufgenommen',
                        description: `${product.name} (${product.quantity} ${product.unit})`,
                        date: product.createdAt || product.purchaseDate,
                        icon: '🪵',
                        color: '#795548'
                    });
                }
            });
            
            // Nach Datum sortieren (neueste zuerst)
            activities.sort((a, b) => new Date(b.date) - new Date(a.date));
            
            // Nur die 10 neuesten zurückgeben
            return activities.slice(0, 10);
        },

        revenueChartData() {
            const data = [];
            const now = new Date();
            let days = [];
            
            switch(this.revenuePeriod) {
                case 'today':
                    // Hourly chart for today
                    for (let i = 0; i < 24; i += 4) {
                        days.push({ label: `${i}:00`, value: 0 });
                    }
                    break;
                case 'week':
                    // Daily chart for this week
                    const day = now.getDay();
                    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
                    const monday = new Date(now.setDate(diff));
                    for (let i = 0; i < 7; i++) {
                        const date = new Date(monday);
                        date.setDate(date.getDate() + i);
                        const dateStr = date.toISOString().split('T')[0];
                        days.push({ 
                            label: date.toLocaleDateString('de-DE', { weekday: 'short' }), 
                            date: dateStr,
                            value: 0 
                        });
                    }
                    break;
                case 'month':
                    // Daily chart for this month (simplified to weeks)
                    const year = now.getFullYear();
                    const month = now.getMonth();
                    const daysInMonth = new Date(year, month + 1, 0).getDate();
                    const weeks = Math.ceil(daysInMonth / 7);
                    for (let i = 0; i < weeks; i++) {
                        days.push({ label: `KW ${i + 1}`, value: 0 });
                    }
                    break;
                case 'year':
                    // Monthly chart
                    const months = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
                    for (let i = 0; i < 12; i++) {
                        days.push({ label: months[i], value: 0 });
                    }
                    break;
                case 'all':
                default:
                    // Yearly chart
                    const currentYear = now.getFullYear();
                    for (let i = currentYear - 4; i <= currentYear; i++) {
                        days.push({ label: String(i), value: 0 });
                    }
            }
            
            // Calculate values
            this.periodOrders.forEach(order => {
                const orderDate = new Date(order.deliveryDate);
                let idx = -1;
                
                switch(this.revenuePeriod) {
                    case 'today':
                        idx = Math.floor(orderDate.getHours() / 4);
                        break;
                    case 'week':
                        const dayOfWeek = orderDate.getDay() || 7; // Convert Sunday from 0 to 7
                        idx = dayOfWeek - 1;
                        break;
                    case 'month':
                        const dayOfMonth = orderDate.getDate();
                        idx = Math.floor((dayOfMonth - 1) / 7);
                        break;
                    case 'year':
                        idx = orderDate.getMonth();
                        break;
                    case 'all':
                        idx = orderDate.getFullYear() - (now.getFullYear() - 4);
                }
                
                if (idx >= 0 && idx < days.length) {
                    days[idx].value += parseFloat(order.total) || 0;
                }
            });
            
            // Calculate heights based on max value
            const maxValue = Math.max(...days.map(d => d.value), 1);
            days.forEach(day => {
                day.height = (day.value / maxValue) * 100;
            });
            
            return days;
        },

        topCustomers() {
            const customerMap = {};
            
            this.periodOrders.forEach(order => {
                if (!customerMap[order.customerName]) {
                    customerMap[order.customerName] = { name: order.customerName, total: 0, orderCount: 0 };
                }
                customerMap[order.customerName].total += parseFloat(order.total) || 0;
                customerMap[order.customerName].orderCount++;
            });
            
            return Object.values(customerMap)
                .sort((a, b) => b.total - a.total)
                .slice(0, 5);
        },

        topProducts() {
            const productMap = {};
            
            this.periodOrders.forEach(order => {
                order.items.forEach(item => {
                    const key = `${item.productName}-${item.logLength}`;
                    if (!productMap[key]) {
                        productMap[key] = { 
                            name: item.productName, 
                            logLength: item.logLength,
                            unit: item.unit,
                            quantitySold: 0, 
                            revenue: 0 
                        };
                    }
                    productMap[key].quantitySold += parseFloat(item.quantity) || 0;
                    
                    // Calculate revenue proportionally
                    const itemTotal = (parseFloat(item.quantity) || 0) * (parseFloat(item.pricePerUnit) || 0);
                    productMap[key].revenue += itemTotal;
                });
            });
            
            return Object.values(productMap)
                .sort((a, b) => b.revenue - a.revenue)
                .slice(0, 5);
        },

        // Customer Details Computed Properties
        customerLifetimeRevenue() {
            if (!this.selectedCustomer) return 0;
            const customerOrders = this.orders.filter(o => o.customerId === this.selectedCustomer.id && o.status !== 'storniert');
            return customerOrders.reduce((sum, o) => sum + (parseFloat(o.total) || 0), 0);
        },

        customerOrderCount() {
            if (!this.selectedCustomer) return 0;
            return this.orders.filter(o => o.customerId === this.selectedCustomer.id).length;
        },

        customerAvgOrderValue() {
            if (!this.selectedCustomer || this.customerOrderCount === 0) return 0;
            return this.customerLifetimeRevenue / this.customerOrderCount;
        },

        customerLastOrderDate() {
            if (!this.selectedCustomer) return null;
            const customerOrders = this.orders.filter(o => o.customerId === this.selectedCustomer.id);
            if (customerOrders.length === 0) return null;
            
            const sorted = customerOrders.sort((a, b) => new Date(b.deliveryDate) - new Date(a.deliveryDate));
            return this.formatDate(sorted[0].deliveryDate);
        },

        // Season year (Juli–Juni): Saison 2025/26 = Juli 2025 bis Juni 2026
        availableSeasonYears() {
            const now = new Date();
            const currentYear = now.getFullYear();
            const years = [];
            
            // Letzte 5 Saisons + aktuelle Saison
            for (let i = 4; i >= 0; i--) {
                years.push(currentYear - i);
            }
            return years;
        },

        selectedSeasonYear() {
            // Automatisch aktuelle Saison auswählen
            const now = new Date();
            const currentYear = now.getFullYear();
            // Wenn wir zwischen Jan-Jun sind, gehört das zur vorherigen Saison (Juni ist Ende)
            // Wenn wir zwischen Jul-Dez sind, gehört das zur aktuellen Saison
            if (now.getMonth() < 6) { // Jan-Jun
                return currentYear - 1;
            } else { // Jul-Dez
                return currentYear;
            }
        },

        // Bestellungen der aktuellen Saison für den Kunden
        currentSeasonOrders() {
            if (!this.selectedCustomer) return [];
            
            const seasonStartYear = this.selectedSeasonYear;
            const seasonEndYear = seasonStartYear + 1;
            
            // Saison: 1. Juli seasonStartYear bis 30. Juni seasonEndYear
            const seasonStart = new Date(seasonStartYear, 6, 1); // 1. Juli (Monat 6 = Juli)
            const seasonEnd = new Date(seasonEndYear, 5, 30); // 30. Juni (Monat 5 = Juni)
            
            return this.orders.filter(o => {
                if (o.customerId !== this.selectedCustomer.id) return false;
                if (o.status === 'storniert') return false;
                
                const orderDate = new Date(o.deliveryDate);
                return orderDate >= seasonStart && orderDate <= seasonEnd;
            });
        },

        // Durchschnitt pro Scheitlänge für aktuelle Saison
        currentSeasonStats() {
            const orders = this.currentSeasonOrders;
            if (orders.length === 0) return [];
            
            // Gruppiere nach Scheitlänge
            const byLogLength = {};
            
            orders.forEach(order => {
                order.items.forEach(item => {
                    const key = `${item.logLength}-${item.unit}`;
                    if (!byLogLength[key]) {
                        byLogLength[key] = {
                            logLength: item.logLength,
                            unit: item.unit,
                            totalQuantity: 0,
                            orderCount: 0
                        };
                    }
                    byLogLength[key].totalQuantity += parseFloat(item.quantity) || 0;
                    byLogLength[key].orderCount++;
                });
            });
            
            // Berechne Durchschnitt pro Bestellung
            return Object.values(byLogLength).map(stat => ({
                ...stat,
                avgQuantity: stat.totalQuantity / stat.orderCount
            })).sort((a, b) => a.logLength - b.logLength);
        },

        // Gefilterte Bestellungen des Kunden
        filteredCustomerOrders() {
            if (!this.selectedCustomer) return [];
            
            let orders = this.orders.filter(o => o.customerId === this.selectedCustomer.id);
            
            // Nach Jahr filtern
            const now = new Date();
            const currentYear = now.getFullYear();
            
            if (this.customerOrdersFilter === 'this_year') {
                const yearStart = new Date(currentYear, 0, 1);
                orders = orders.filter(o => new Date(o.deliveryDate) >= yearStart);
            } else if (this.customerOrdersFilter === 'last_year') {
                const lastYearStart = new Date(currentYear - 1, 0, 1);
                const thisYearStart = new Date(currentYear, 0, 1);
                orders = orders.filter(o => {
                    const d = new Date(o.deliveryDate);
                    return d >= lastYearStart && d < thisYearStart;
                });
            }
            
            // Sortieren nach Datum (neueste zuerst)
            return orders.sort((a, b) => new Date(b.deliveryDate) - new Date(a.deliveryDate));
        },

        // Vorjahres-Vergleich (aktuelle Saison vs. letzte Saison)
        previousSeasonOrders() {
            if (!this.selectedCustomer) return [];
            
            const prevSeasonStartYear = this.selectedSeasonYear - 1;
            const prevSeasonEndYear = prevSeasonStartYear + 1;
            
            // Letzte Saison: 1. Juli (Jahr-1) bis 30. Juni (Jahr)
            const seasonStart = new Date(prevSeasonStartYear, 6, 1);
            const seasonEnd = new Date(prevSeasonEndYear, 5, 30);
            
            return this.orders.filter(o => {
                if (o.customerId !== this.selectedCustomer.id) return false;
                if (o.status === 'storniert') return false;
                
                const orderDate = new Date(o.deliveryDate);
                return orderDate >= seasonStart && orderDate <= seasonEnd;
            });
        },

        seasonComparison() {
            const currentRevenue = this.currentSeasonOrders.reduce((sum, o) => sum + parseFloat(o.total), 0);
            const prevRevenue = this.previousSeasonOrders.reduce((sum, o) => sum + parseFloat(o.total), 0);
            
            const currentQuantity = {};
            const prevQuantity = {};
            
            // Mengen nach Scheitlänge aggregieren
            this.currentSeasonOrders.forEach(o => {
                o.items.forEach(item => {
                    const key = `${item.logLength}-${item.unit}`;
                    if (!currentQuantity[key]) currentQuantity[key] = 0;
                    currentQuantity[key] += parseFloat(item.quantity);
                });
            });
            
            this.previousSeasonOrders.forEach(o => {
                o.items.forEach(item => {
                    const key = `${item.logLength}-${item.unit}`;
                    if (!prevQuantity[key]) prevQuantity[key] = 0;
                    prevQuantity[key] += parseFloat(item.quantity);
                });
            });
            
            // Vergleich berechnen
            const comparisons = [];
            const allKeys = [...new Set([...Object.keys(currentQuantity), ...Object.keys(prevQuantity)])];
            
            allKeys.forEach(key => {
                const [logLength, unit] = key.split('-');
                const curr = currentQuantity[key] || 0;
                const prev = prevQuantity[key] || 0;
                const diff = curr - prev;
                const percentChange = prev > 0 ? ((curr - prev) / prev) * 100 : (curr > 0 ? 100 : 0);
                
                comparisons.push({
                    logLength,
                    unit,
                    current: curr,
                    previous: prev,
                    diff,
                    percentChange
                });
            });
            
            return {
                revenue: {
                    current: currentRevenue,
                    previous: prevRevenue,
                    diff: currentRevenue - prevRevenue,
                    percentChange: prevRevenue > 0 ? ((currentRevenue - prevRevenue) / prevRevenue) * 100 : (currentRevenue > 0 ? 100 : 0)
                },
                quantities: comparisons.sort((a, b) => a.logLength - b.logLength)
            };
        },

        // Nächste Bestellung vorhersagen
        nextOrderPrediction() {
            return this.customerNextOrderPrediction(this.selectedCustomer);
        },

        // Treue-Rabatt Empfehlung
        loyaltyDiscountRecommendation() {
            if (!this.selectedCustomer) return null;
            
            const totalRevenue = this.customerLifetimeRevenue;
            const orderCount = this.customerOrderCount;
            
            // Rabatt-Stufen basierend auf Umsatz
            let tier = '';
            let recommendedPercent = 0;
            let nextTierThreshold = 0;
            let progress = 0;
            
            if (totalRevenue >= 5000) {
                tier = 'Platin';
                recommendedPercent = 8;
                nextTierThreshold = 0;
                progress = 100;
            } else if (totalRevenue >= 2500) {
                tier = 'Gold';
                recommendedPercent = 5;
                nextTierThreshold = 5000;
                progress = ((totalRevenue - 2500) / 2500) * 100;
            } else if (totalRevenue >= 1000) {
                tier = 'Silber';
                recommendedPercent = 3;
                nextTierThreshold = 2500;
                progress = ((totalRevenue - 1000) / 1500) * 100;
            } else if (totalRevenue >= 500) {
                tier = 'Bronze';
                recommendedPercent = 2;
                nextTierThreshold = 1000;
                progress = ((totalRevenue - 500) / 500) * 100;
            } else {
                tier = 'Standard';
                recommendedPercent = 0;
                nextTierThreshold = 500;
                progress = (totalRevenue / 500) * 100;
            }
            
            return {
                tier,
                recommendedPercent,
                nextTierThreshold,
                progress: Math.min(progress, 100),
                totalRevenue,
                orderCount,
                avgOrderValue: this.customerAvgOrderValue
            };
        },

        // WhatsApp Nachricht vorbereiten
        getWhatsAppMessage(template) {
            if (!this.selectedCustomer) return '';
            
            const prediction = this.nextOrderPrediction;
            const loyalty = this.loyaltyDiscountRecommendation;
            
            const messages = {
                reminder: () => {
                    if (!prediction) {
                        return `Hallo ${this.selectedCustomer.name}! 👋%0A%0AEs ist wieder soweit – die nächste Brennholz-Bestellung steht an!%0A%0AWollen wir eine Lieferung planen? Einfach antworten! 🔥`;
                    }
                    const dateStr = prediction.predictedDate.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
                    return `Hallo ${this.selectedCustomer.name}! 👋%0A%0AEs ist wieder soweit – die nächste Brennholz-Bestellung steht an! Basierend auf Ihren bisherigen Bestellungen empfehlen wir eine Lieferung am ${dateStr}.%0A%0AWollen wir das so planen? Einfach antworten! 🔥`;
                },
                loyalty: () => {
                    if (!loyalty || loyalty.recommendedPercent === 0) return '';
                    return `Hallo ${this.selectedCustomer.name}! 👋%0A%0AAls treuer Kunde (Umsatz: €${loyalty.totalRevenue.toFixed(2)}) haben Sie sich einen ${loyalty.recommendedPercent}% Treue-Rabatt verdient! 🎉%0A%0ABei Ihrer nächsten Bestellung einfach diesen Code nennen: LOYAL${loyalty.recommendedPercent}%0A%0AVielen Dank für Ihre Treue! 🔥`;
                },
                seasonal: () => {
                    return `Hallo ${this.selectedCustomer.name}! 👋%0A%0ADie neue Heizsaison kommt! 🍂 Haben Sie schon genug Brennholz für den Winter?%0A%0AJetzt bestellen und von aktuellen Preisen profitieren. Gerne liefern wir Ihnen! 🔥%0A%0AFragen Sie einfach nach Ihrem persönlichen Angebot!`;
                }
            };
            
            return messages[template] ? messages[template]() : '';
        },

        openWhatsApp(template) {
            if (!this.selectedCustomer) return;
            
            const message = this.getWhatsAppMessage(template);
            if (!message) {
                alert('Keine Nachricht verfügbar');
                return;
            }
            
            // Telefonnumer formatieren (nur Ziffern, Ländervorwahl)
            let phone = this.selectedCustomer.phone || '';
            phone = phone.replace(/[^0-9+]/g, '');
            
            // Wenn keine Ländervorwahl, deutsche hinzufügen
            if (!phone.startsWith('+')) {
                if (phone.startsWith('0')) {
                    phone = '+49' + phone.substring(1);
                } else if (phone.startsWith('49')) {
                    phone = '+' + phone;
                } else {
                    phone = '+49' + phone;
                }
            }
            
            const url = `https://wa.me/${phone}?text=${message}`;
            window.open(url, '_blank');
        },

        recentExpenses() {
            return this.expenses
                .sort((a, b) => new Date(b.date) - new Date(a.date))
                .slice(0, 10);
        },

        expensesByCategory() {
            const categoryMap = {};
            const now = new Date();
            let startDate = null;
            
            // Fallback wenn expenses nicht geladen wurden
            if (!this.expenses || !Array.isArray(this.expenses)) {
                return categoryMap;
            }
            
            switch(this.revenuePeriod) {
                case 'today':
                    startDate = now.toISOString().split('T')[0];
                    break;
                case 'week':
                    const day = now.getDay();
                    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
                    const monday = new Date(now.setDate(diff));
                    startDate = monday.toISOString().split('T')[0];
                    break;
                case 'month':
                    startDate = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
                    break;
                case 'year':
                    startDate = new Date(now.getFullYear(), 0, 1).toISOString().split('T')[0];
                    break;
                case 'all':
                default:
                    startDate = '2000-01-01';
            }
            
            this.expenses.filter(e => e.date >= startDate).forEach(expense => {
                if (!categoryMap[expense.category]) {
                    categoryMap[expense.category] = { total: 0, count: 0 };
                }
                categoryMap[expense.category].total += parseFloat(expense.amount) || 0;
                categoryMap[expense.category].count++;
            });
            
            return categoryMap;
        },

        // ===== Berichte (Port aus der nativen App) =====
        bestandsGesamtRM() {
            return this.products.reduce((sum, p) => sum + this.mengeInRM(p.quantity, p.unit), 0);
        },

        bestandsGruppen() {
            const gruppen = {};
            this.products.forEach(p => {
                const key = p.wood_type || p.woodType || 'Sonstige';
                if (!gruppen[key]) gruppen[key] = { name: key, produkte: [], summeRM: 0 };
                gruppen[key].produkte.push(p);
                gruppen[key].summeRM += this.mengeInRM(p.quantity, p.unit);
            });
            return Object.values(gruppen).sort((a, b) => a.name.localeCompare(b.name));
        },

        verkaufMonate() {
            const jetzt = new Date();
            const monate = [];
            for (let i = 11; i >= 0; i--) {
                const d = new Date(jetzt.getFullYear(), jetzt.getMonth() - i, 1);
                monate.push({
                    key: d.getFullYear() + '-' + d.getMonth(),
                    label: d.toLocaleDateString('de-DE', { month: 'short' }),
                    wert: 0,
                    count: 0
                });
            }
            const index = {};
            monate.forEach(m => { index[m.key] = m; });
            this.orders.forEach(order => {
                if (!order.items) return;
                const d = new Date(order.deliveryDate || order.delivery_date);
                if (isNaN(d)) return;
                const m = index[d.getFullYear() + '-' + d.getMonth()];
                if (!m) return;
                order.items.forEach(item => {
                    m.wert += this.mengeInRM(item.quantity, item.unit);
                });
                m.count++;
            });
            const max = Math.max(...monate.map(m => m.wert), 1);
            monate.forEach(m => { m.height = Math.round(m.wert / max * 100); });
            return monate;
        },

        verkauf12MonateRM() {
            return this.verkaufMonate.reduce((s, m) => s + m.wert, 0);
        },

        umschlagZeilen() {
            const verkauft = {};
            this.orders.forEach(order => {
                (order.items || []).forEach(item => {
                    const produkt = this.products.find(p => p.id === item.productId);
                    const holzart = (produkt && (produkt.wood_type || produkt.woodType)) || 'Sonstige';
                    verkauft[holzart] = (verkauft[holzart] || 0) + this.mengeInRM(item.quantity, item.unit);
                });
            });
            const holzarten = new Set([
                ...Object.keys(verkauft),
                ...this.products.map(p => p.wood_type || p.woodType || 'Sonstige')
            ]);
            const zeilen = [];
            holzarten.forEach(holzart => {
                const bestandRM = this.products
                    .filter(p => (p.wood_type || p.woodType || 'Sonstige') === holzart)
                    .reduce((s, p) => s + this.mengeInRM(p.quantity, p.unit), 0);
                const verkauftRM = verkauft[holzart] || 0;
                if (bestandRM > 0 || verkauftRM > 0) {
                    zeilen.push({
                        name: holzart,
                        verkauftRM: verkauftRM,
                        bestandRM: bestandRM,
                        quote: bestandRM > 0 ? verkauftRM / bestandRM : 0
                    });
                }
            });
            return zeilen.sort((a, b) => b.verkauftRM - a.verkauftRM);
        },

        nachbestellProdukte() {
            const schwelle = parseFloat(this.inventorySettings.warnschwelleRM) || 0;
            return this.products
                .map(p => {
                    const bestandRM = this.mengeInRM(p.quantity, p.unit);
                    return {
                        id: p.id,
                        name: p.name,
                        wood_type: p.wood_type || p.woodType,
                        bestandRM: bestandRM,
                        fehlRM: Math.max(0, schwelle - bestandRM)
                    };
                })
                .filter(p => p.bestandRM < schwelle)
                .sort((a, b) => a.bestandRM - b.bestandRM);
        },

        // ===== Reservierungen =====
        offeneReservierungen() {
            return this.reservations
                .filter(r => r.status === 'offen')
                .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        },

        reservierungenGesamtRM() {
            return this.offeneReservierungen.reduce((sum, r) =>
                sum + this.reservationItems(r).reduce((itemSum, item) => itemSum + this.mengeInRM(item.quantity, item.unit), 0), 0);
        },

        detailReservierungen() {
            if (!this.detailProduct) return [];
            return this.offeneReservierungen.filter(r => this.reservationItems(r).some(item => item.productId === this.detailProduct.id));
        },

        pendingConvertReservation() {
            if (!this.pendingConvertReservationId) return null;
            return this.reservations.find(r => r.id === this.pendingConvertReservationId) || null;
        },

        // ===== Warteliste =====
        openWaitlist() {
            return this.waitlist
                .filter(w => w.status === 'offen' || w.status === 'kontaktiert')
                .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
        },

        openWaitlistCount() {
            return this.openWaitlist.length;
        },

        waitlistEntries() {
            let list;
            if (this.waitlistFilter === 'erledigt') list = this.waitlist.filter(w => w.status === 'erledigt');
            else if (this.waitlistFilter === 'alle') list = [...this.waitlist];
            else list = this.openWaitlist;
            return list.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
        },

        detailWarteliste() {
            if (!this.detailProduct) return [];
            return this.openWaitlist.filter(w => w.productId && w.productId === this.detailProduct.id);
        },

        // ===== Rundruf =====
        broadcastRecipients() {
            return this.customers
                .filter(c => c && c.broadcastConsent && String(c.phone || '').trim())
                .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'de'));
        },

        broadcastConsentWithoutPhone() {
            return this.customers.filter(c => c && c.broadcastConsent && !String(c.phone || '').trim()).length;
        },

        broadcastSelectedCount() {
            const ids = new Set(this.broadcastRecipients.map(c => c.id));
            return (this.broadcastSelectedIds || []).filter(id => ids.has(id)).length;
        },

        broadcastMessageText() {
            return (this.broadcastMessage || '').trim();
        },

        broadcastHasOptOut() {
            return /stop|abbestell|abmeld|widerruf/i.test(this.broadcastMessage || '');
        },

        broadcastPreview() {
            const customer = this.broadcastRecipients.find(c => this.broadcastSelectedIds.includes(c.id))
                || this.broadcastRecipients[0]
                || { name: 'Max Mustermann', phone: '+49 170 0000000' };
            return this.buildBroadcastMessage(customer);
        },

        broadcastRunning() {
            return this.broadcastQueue.length > 0 && this.broadcastQueueIndex < this.broadcastQueue.length;
        },

        broadcastFinished() {
            return this.broadcastQueue.length > 0 && this.broadcastQueueIndex >= this.broadcastQueue.length;
        },

        broadcastCurrentRecipient() {
            if (!this.broadcastRunning) return null;
            const id = this.broadcastQueue[this.broadcastQueueIndex];
            return this.customers.find(c => c.id === id) || null;
        },

        reservationVerfuegbarText() {
            const p = this.products.find(pp => pp.id === this.newReservation.productId);
            if (!p) return '';
            const restInProduktEinheit = Math.max(0, this.verfuegbareMenge(p, this.editingReservationId) - this.reservationDraftQuantityForProduct(p.id));
            const verfuegbarInUnit = this.rmInUnit(this.mengeInRM(restInProduktEinheit, p.unit), this.newReservation.unit);
            return Math.max(0, verfuegbarInUnit).toLocaleString('de-DE', { maximumFractionDigits: 2 }) + ' ' + this.newReservation.unit;
        },

        selectedCustomerReservations() {
            if (!this.selectedCustomer) return [];
            return this.reservations
                .filter(r => r.customerId === this.selectedCustomer.id)
                .sort((a, b) => {
                    if ((a.status === 'offen') !== (b.status === 'offen')) return a.status === 'offen' ? -1 : 1;
                    return new Date(b.createdAt) - new Date(a.createdAt);
                });
        },

        dueReservationReminders() {
            const now = this.currentTime || Date.now();
            return this.reservations
                .filter(r => r.status === 'offen' && r.reminderAt && !r.reminderDismissed
                    && new Date(r.reminderAt).getTime() <= now)
                .sort((a, b) => new Date(a.reminderAt) - new Date(b.reminderAt));
        },

        dueCustomerOrderReminders() {
            return this.customers.map(customer => {
                if (!customer.reminderEnabled) return null;
                const prediction = this.customerNextOrderPrediction(customer);
                if (!prediction || !prediction.shouldRemindNow) return null;
                const key = `${customer.id}|${prediction.predictedDate.toISOString().slice(0, 10)}`;
                if (customer.reminderDismissedFor === key) return null;
                return { key, customer, prediction };
            }).filter(Boolean);
        },

        reminderReservation() {
            if (!this.reminderReservationId) return null;
            return this.reservations.find(r => r.id === this.reminderReservationId) || null;
        },

    },

    watch: {
        // Restmenge der Haupt-Scheitlänge beim Anlegen automatisch aktualisieren
        'newProduct.quantity'() {
            if (this.showAddProduct) this.syncNewProductSplits();
        },
        'newProduct.logLength'(newLength, oldLength) {
            if (!this.showAddProduct || newLength === '' || newLength == null) return;
            const splits = this.newProduct.quantitySplits || {};
            if (oldLength && splits[oldLength]) delete splits[oldLength];
            this.syncNewProductSplits();
        },
        // Bestell-Modal geschlossen ohne Speichern → ausstehende Reservierungs-Umwandlung verwerfen
        showAddOrder(val) {
            if (val) {
                this.newOrder.storageLocationIndex = this.defaultOrderStorageLocation();
                this.newOrderItemQuantity = 1;
                this.newOrderItemUnit = 'SRM';
                this.newOrderItemLogLength = this.customerOrderLogLength(
                    this.customers.find(c => c.id === this.newOrder.customerId));
            } else {
                if (this.pendingConvertReservationId) this.newOrder = emptyOrder();
                this.pendingConvertReservationId = null;
            }
        }
    },

    beforeUnmount() {
        if (this.reminderTimer) {
            clearInterval(this.reminderTimer);
            this.reminderTimer = null;
        }
    },

    async mounted() {
        // Drive Edition: Kein Login — Daten kommen aus localStorage,
        // ggf. angereichert mit neueren Daten aus Google Drive.
        this.currentTime = Date.now();
        this.reminderTimer = setInterval(() => {
            this.currentTime = Date.now();
        }, 1000);
        this.loadCompanySettings();
        this.loadStorageLocations();
        this.initWeekStart();
        this.loadInventorySettings();
        this.refreshDriveStatus();

        // Drive-Sync beim Start (verbindet still, wenn eingerichtet)
        if (typeof DriveSync !== 'undefined') {
            const status = await DriveSync.syncOnStartup();
            console.log('Drive-Sync beim Start:', status);
            if (status === 'applied_remote') {
                // Seite mit frischen Daten neu laden (einmalig)
                if (!sessionStorage.getItem('fwf_drive_reloaded')) {
                    sessionStorage.setItem('fwf_drive_reloaded', '1');
                    window.location.reload();
                    return;
                }
            }
        }
        sessionStorage.removeItem('fwf_drive_reloaded');

        // Daten laden
        await this.loadData();
    },

    methods: {
        // Drive Edition: Kein Login nötig
        checkAuth() {},

        loadCompanySettings() {
            const saved = localStorage.getItem('firewoodflow_company');
            if (saved) {
                const data = JSON.parse(saved);
                this.companyName = data.name || '';
                this.companyLogo = data.logo || '';
                this.companyAddress = data.address || '';
                this.costPerKm = data.costPerKm || 1.50;
                this.roundingMode = data.roundingMode || 'exact';
                let template = data.whatsappConfirmationTemplate || `Hallo {customer_name},\n\nvielen Dank für Ihre Bestellung bei {company_name}!\n\n📦 **Bestellübersicht**:\n{items}\n\n💰 **Gesamtsumme**: {total} (inkl. {delivery_costs} Lieferkosten)\n\n📅 **Lieferdatum**: {delivery_date}\n📍 **Lieferadresse**: {delivery_address}\n\nBei Fragen antworten Sie einfach auf diese Nachricht.\n\nMit freundlichen Grüßen,\nIhr {company_name} Team`;
                // Falls der Firmenname früher fest in die Vorlage geschrieben wurde,
                // durch den Platzhalter ersetzen, damit spätere Namensänderungen greifen.
                this.whatsappConfirmationTemplate = this.prepareWhatsAppTemplate(template, null);
                if (this.whatsappConfirmationTemplate !== data.whatsappConfirmationTemplate) {
                    data.whatsappConfirmationTemplate = this.whatsappConfirmationTemplate;
                    localStorage.setItem('firewoodflow_company', JSON.stringify(data));
                }
                this.broadcastConsentTemplate = data.broadcastConsentTemplate || DEFAULT_BROADCAST_CONSENT_TEMPLATE;
                this.broadcastMessage = data.broadcastDraft || '';
            }
            
            // Inventar-Einstellungen laden
            this.loadInventorySettings();
        },

        loadInventorySettings() {
            // Drive Edition: direkt aus localStorage
            const saved = localStorage.getItem('firewoodflow_inventory_settings');
            if (saved) {
                const data = JSON.parse(saved);
                this.inventorySettings = {
                    warnschwelleRM: (data.warnschwelleRM !== undefined ? data.warnschwelleRM : this.inventorySettings.warnschwelleRM),
                    woodTypes: data.woodTypes || this.inventorySettings.woodTypes,
                    productTypes: data.productTypes || this.inventorySettings.productTypes,
                    drynessLevels: data.drynessLevels || this.inventorySettings.drynessLevels,
                    logLengths: data.logLengths || this.inventorySettings.logLengths
                };
                console.log('✓ Inventar-Einstellungen aus localStorage geladen');
            }
        },

        async saveInventorySettings() {
            // Drive Edition: lokal + Drive-Sync
            localStorage.setItem('firewoodflow_inventory_settings', JSON.stringify(this.inventorySettings));
            scheduleDriveSync();
        },

        toggleWoodType(woodType) {
            // Holzsorte aus Array entfernen oder hinzufügen
            const index = this.inventorySettings.woodTypes.indexOf(woodType);
            if (index > -1) {
                this.inventorySettings.woodTypes.splice(index, 1);
            } else {
                this.inventorySettings.woodTypes.push(woodType);
            }
            this.saveInventorySettings();
        },

        addWoodType() {
            const newType = prompt('Neue Holzsorte eingeben:', '');
            if (newType && newType.trim()) {
                const trimmed = newType.trim();
                if (!this.inventorySettings.woodTypes.includes(trimmed)) {
                    this.inventorySettings.woodTypes.push(trimmed);
                    this.inventorySettings.woodTypes.sort();
                    this.saveInventorySettings();
                    alert('✓ Holzsorte "' + trimmed + '" hinzugefügt!');
                } else {
                    alert('Diese Holzsorte existiert bereits.');
                }
            }
        },

        removeWoodType(woodType) {
            this.inventorySettings.woodTypes = this.inventorySettings.woodTypes.filter(w => w !== woodType);
            this.saveInventorySettings();
        },

        addProductType() {
            const newType = prompt('Neue Produktart eingeben:', '');
            if (newType && newType.trim()) {
                const trimmed = newType.trim();
                if (!this.inventorySettings.productTypes.includes(trimmed)) {
                    this.inventorySettings.productTypes.push(trimmed);
                    this.saveInventorySettings();
                    alert('✓ Produktart "' + trimmed + '" hinzugefügt!');
                } else {
                    alert('Diese Produktart existiert bereits.');
                }
            }
        },

        removeProductType(productType) {
            this.inventorySettings.productTypes = this.inventorySettings.productTypes.filter(t => t !== productType);
            this.saveInventorySettings();
        },

        toggleDrynessLevel(key) {
            // Trocknungsgrad aktivieren/deaktivieren
            const level = this.inventorySettings.drynessLevels.find(l => l.key === key);
            if (level) {
                level.active = !level.active;
                this.saveInventorySettings();
            }
        },

        addDrynessLevel() {
            const label = prompt('Bezeichnung für neuen Trocknungsgrad eingeben:', 'Lufttrocken');
            if (label && label.trim()) {
                const trimmed = label.trim();
                const key = trimmed.toLowerCase().replace(/\s+/g, '_');
                if (!this.inventorySettings.drynessLevels.find(l => l.key === key)) {
                    this.inventorySettings.drynessLevels.push({
                        key: key,
                        label: trimmed,
                        active: true
                    });
                    this.saveInventorySettings();
                    alert('✓ Trocknungsgrad "' + trimmed + '" hinzugefügt!');
                } else {
                    alert('Dieser Trocknungsgrad existiert bereits.');
                }
            }
        },

        editDrynessLevel(key) {
            const level = this.inventorySettings.drynessLevels.find(l => l.key === key);
            if (level) {
                const newLabel = prompt('Bezeichnung bearbeiten:', level.label);
                if (newLabel && newLabel.trim()) {
                    level.label = newLabel.trim();
                    this.saveInventorySettings();
                    alert('✓ Trocknungsgrad aktualisiert!');
                }
            }
        },

        removeDrynessLevel(key) {
            this.inventorySettings.drynessLevels = this.inventorySettings.drynessLevels.filter(l => l.key !== key);
            this.saveInventorySettings();
        },

        addLogLength() {
            const newLength = parseInt(prompt('Scheitlänge in cm eingeben:', '25'));
            if (newLength && !this.inventorySettings.logLengths.includes(newLength)) {
                this.inventorySettings.logLengths.push(newLength);
                this.inventorySettings.logLengths.sort((a, b) => a - b);
                this.saveInventorySettings();
            }
        },

        removeLogLength(length) {
            this.inventorySettings.logLengths = this.inventorySettings.logLengths.filter(l => l !== length);
            this.saveInventorySettings();
        },

        saveCompanySettings() {
            // Firmenname geändert? Dann den alten Namen in der Vorlage durch den
            // Platzhalter {company_name} ersetzen, damit der Text mitzieht.
            try {
                const previous = JSON.parse(localStorage.getItem('firewoodflow_company') || '{}');
                const oldName = (previous.name || '').trim();
                const newName = (this.companyName || '').trim();
                this.whatsappConfirmationTemplate = this.prepareWhatsAppTemplate(
                    this.whatsappConfirmationTemplate,
                    oldName && oldName !== newName ? oldName : null
                );
            } catch (e) { /* ignorieren */ }

            const data = {
                name: this.companyName,
                logo: this.companyLogo,
                address: this.companyAddress,
                costPerKm: this.costPerKm,
                roundingMode: this.roundingMode,
                whatsappConfirmationTemplate: this.whatsappConfirmationTemplate,
                broadcastConsentTemplate: this.broadcastConsentTemplate,
                broadcastDraft: this.broadcastMessage
            };
            localStorage.setItem('firewoodflow_company', JSON.stringify(data));
            
            // Lagerplätze ebenfalls lokal speichern (firewoodflow_company_settings)
            const savedSettings = localStorage.getItem('firewoodflow_company_settings');
            let settings = {};
            try { settings = JSON.parse(savedSettings || '{}'); } catch (e) { settings = {}; }
            settings.storageLocations = this.storageLocations;
            settings.defaultStorageLocationIndex = this.defaultStorageLocationIndex;
            localStorage.setItem('firewoodflow_company_settings', JSON.stringify(settings));
            
            scheduleDriveSync();
        },

        // Storage Location Methods
        async loadStorageLocations() {
            // Drive Edition: Lagerplätze liegen in localStorage
            const saved = localStorage.getItem('firewoodflow_company_settings');
            if (saved) {
                const settings = JSON.parse(saved);
                this.storageLocations = settings.storageLocations || [];
                this.defaultStorageLocationIndex = this.validStorageLocationIndex(settings.defaultStorageLocationIndex) ?? '';
            }
        },

        validStorageLocationIndex(value) {
            if (value == null || value === '') return null;
            const index = Number(value);
            return Number.isInteger(index) && this.storageLocations[index] ? index : null;
        },

        defaultOrderStorageLocation() {
            return this.storageLocations.length === 1 ? 0
                : (this.validStorageLocationIndex(this.defaultStorageLocationIndex) ?? '');
        },

        async addStorageLocation() {
            const name = prompt('Name für den Lagerplatz (z.B. "Hauptlager", "Außenlager Nord"):', 'Lager ' + (this.storageLocations.length + 1));
            if (!name || !name.trim()) return;
            
            const address = prompt('Adresse oder GPS-Koordinaten des Lagerplatzes:', '');
            
            this.storageLocations.push({
                name: name.trim(),
                address: address ? address.trim() : '',
                sort_order: this.storageLocations.length
            });
            this.saveCompanySettings();
            alert('✓ Lagerplatz "' + name.trim() + '" hinzugefügt!');
        },

        async editStorageLocation(index) {
            const loc = this.storageLocations[index];
            if (!loc) return;
            
            const newName = prompt('Name bearbeiten:', loc.name);
            if (!newName || !newName.trim()) return;
            
            const newAddress = prompt('Adresse/GPS bearbeiten:', loc.address || '');
            
            loc.name = newName.trim();
            loc.address = newAddress ? newAddress.trim() : '';
            this.saveCompanySettings();
            alert('✓ Lagerplatz aktualisiert!');
        },

        async removeStorageLocation(index) {
            const loc = this.storageLocations[index];
            if (!loc) return;
            
            if (!confirm('Möchtest du den Lagerplatz "' + loc.name + '" wirklich löschen?')) return;
            
            const defaultIndex = this.defaultStorageLocationIndex;
            this.storageLocations.splice(index, 1);
            if (defaultIndex === index) this.defaultStorageLocationIndex = '';
            else if (defaultIndex !== '' && defaultIndex > index) this.defaultStorageLocationIndex = defaultIndex - 1;
            this.saveCompanySettings();
            alert('✓ Lagerplatz gelöscht.');
        },

        getActiveWoodTypes() {
            return this.inventorySettings.woodTypes || [];
        },

        getActiveDrynessLevels() {
            return (this.inventorySettings.drynessLevels || []).filter(d => d.active !== false);
        },

        getDrynessLabel(level) {
            // Kann entweder ein String (key) oder ein Object sein
            if (typeof level === 'string') {
                const found = (this.inventorySettings.drynessLevels || []).find(d => d.key === level);
                return found ? found.label : level;
            }
            return level.label || level;
        },

        async handleLogoUpload(event) {
            const file = event.target.files[0];
            if (!file) return;

            // Dateityp prüfen
            const validTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
            if (!validTypes.includes(file.type)) {
                alert('Bitte nur JPG, PNG, GIF oder WebP Bilder verwenden.');
                return;
            }

            // Dateigröße prüfen (max 2MB)
            const maxSize = 2 * 1024 * 1024;
            if (file.size > maxSize) {
                alert('Das Bild darf maximal 2MB groß sein.');
                return;
            }

            // Bild einlesen und als Base64 speichern
            const reader = new FileReader();
            reader.onload = (e) => {
                const base64String = e.target.result;
                
                // Komprimieren wenn nötig (für große Bilder)
                if (file.size > 500 * 1024) {
                    this.compressImage(base64String, (compressed) => {
                        this.companyLogo = compressed;
                        this.saveCompanySettings();
                        alert('Logo erfolgreich hochgeladen!');
                    });
                } else {
                    this.companyLogo = base64String;
                    this.saveCompanySettings();
                    alert('Logo erfolgreich hochgeladen!');
                }
            };
            reader.onerror = () => {
                alert('Fehler beim Lesen des Bildes.');
            };
            reader.readAsDataURL(file);

            // Input zurücksetzen damit gleiches Bild nochmal gewählt werden kann
            this.$refs.logoInput.value = '';
        },

        compressImage(base64, callback) {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                let width = img.width;
                let height = img.height;

                // Maximal 300px Breite/Höhe für Speicherplatz
                const maxDim = 300;
                if (width > maxDim || height > maxDim) {
                    if (width > height) {
                        height = Math.round(height * maxDim / width);
                        width = maxDim;
                    } else {
                        width = Math.round(width * maxDim / height);
                        height = maxDim;
                    }
                }

                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);

                // Als JPEG mit 80% Qualität komprimieren
                const compressed = canvas.toDataURL('image/jpeg', 0.8);
                callback(compressed);
            };
            img.src = base64;
        },

        removeLogo() {
            if (confirm('Möchtest du das Logo wirklich entfernen?')) {
                this.companyLogo = null;
                this.saveCompanySettings();
            }
        },

        // Preis-Tabellen Methoden für Scheitholz
        getPriceForLength(length, unit) {
            const prices = this.newProduct.priceLengths || {};
            const lengthPrices = prices[length];
            
            // Wenn keine Preise für diese Länge existieren, leeren String zurück
            if (!lengthPrices) {
                return '';
            }
            
            if (unit === 'SRM') {
                const srm = lengthPrices.srm;
                if (srm === undefined || srm === null || srm === '') {
                    return '';
                }
                return String(srm);
            } else if (unit === 'RM') {
                const rm = lengthPrices.rm;
                if (rm !== undefined && rm !== null && rm !== '') {
                    return String(rm);
                }
                
                const srm = lengthPrices.srm;
                if (srm !== undefined && srm !== null && srm !== '' && !isNaN(parseFloat(srm))) {
                    const srmNum = parseFloat(srm);
                    if (srmNum > 0) {
                        const calculated = (srmNum * 1.42).toFixed(2);
                        return calculated;
                    }
                }
                return '';
            }
            return '';
        },

        // Initialisiere priceLengths Struktur beim ersten Öffnen
        initPriceLengths() {
            if (!this.newProduct.priceLengths) {
                this.newProduct.priceLengths = {};
            }
            this.inventorySettings.logLengths.forEach(length => {
                if (!this.newProduct.priceLengths[length]) {
                    this.newProduct.priceLengths[length] = { srm: '', rm: '' };
                }
            });
        },

        // Modal öffnen und priceLengths initialisieren
        openAddProductModal() {
            this.newProduct.priceLengths = {};
            this.inventorySettings.logLengths.forEach(length => {
                this.newProduct.priceLengths[length] = { srm: '', rm: '' };
            });
            this.showAddProduct = true;
            this.syncNewProductSplits();
        },

        // Wird aufgerufen wenn SRM-Preis geändert wird (beim neuen Produkt)
        onSRMPriceChange(length, value) {
            // Sicherstellen dass die Struktur existiert
            if (!this.newProduct.priceLengths[length]) {
                this.newProduct.priceLengths[length] = { srm: '', rm: '' };
            }
            
            // SRM speichern
            this.newProduct.priceLengths[length].srm = value;
            
            // RM automatisch berechnen
            if (value && value !== '' && !isNaN(parseFloat(value))) {
                const calculatedRM = (parseFloat(value) * 1.42).toFixed(2);
                this.newProduct.priceLengths[length].rm = calculatedRM;
            } else {
                this.newProduct.priceLengths[length].rm = '';
            }
            
            // Vue 3 reactivity trigger
            this.newProduct = { ...this.newProduct, priceLengths: { ...this.newProduct.priceLengths } };
        },

        // Wird aufgerufen wenn Preis beim Bearbeiten geändert wird
        onEditProductPriceChange(length, unit) {
            // Sicherstellen dass die Struktur existiert
            if (!this.editingProduct.priceLengths) {
                this.editingProduct.priceLengths = {};
            }
            if (!this.editingProduct.priceLengths[length]) {
                this.editingProduct.priceLengths[length] = { srm: '', rm: '' };
            }
            
            // Bei SRM-Änderung RM automatisch berechnen
            if (unit === 'SRM') {
                const srmValue = this.editingProduct.priceLengths[length].srm;
                
                if (srmValue && srmValue !== '' && !isNaN(parseFloat(srmValue))) {
                    const calculatedRM = (parseFloat(srmValue) * 1.42).toFixed(2);
                    this.editingProduct.priceLengths[length].rm = calculatedRM;
                } else {
                    this.editingProduct.priceLengths[length].rm = '';
                }
            }
            
            // Vue 3 reactivity trigger
            this.editingProduct = { ...this.editingProduct, priceLengths: { ...this.editingProduct.priceLengths } };
        },

        // Felder sowohl snake_case (Speicherung/Cloud) als auch camelCase (UI)
        // spiegeln, damit Inventarliste, Suche und Bestellungen die Werte immer finden.
        // Quelle der Wahrheit ist snake_case, falls beide vorhanden sind (verhindert veraltete Aliasse).
        normalizeProduct(p) {
            if (!p || typeof p !== 'object') return p;
            const pairs = [
                ['wood_type', 'woodType'],
                ['log_length', 'logLength'],
                ['price_lengths', 'priceLengths'],
                ['quantity_splits', 'quantitySplits'],
                ['storage_location_index', 'storageLocationIndex'],
                ['initial_quantity', 'initialQuantity'],
                ['purchase_date', 'purchaseDate'],
                ['product_type', 'productType'],
                ['purchase_price', 'purchasePrice'],
                ['price_input_mode', 'priceInputMode']
            ];
            const out = { ...p };
            pairs.forEach(([snake, camel]) => {
                if (out[snake] !== undefined) {
                    out[camel] = out[snake];
                } else if (out[camel] !== undefined) {
                    out[snake] = out[camel];
                }
            });
            return out;
        },

        async loadData() {
            // Drive Edition: Alle Daten kommen aus localStorage
            // (Drive-Sync laeuft vorher in mounted() und haelt sie aktuell)
            const savedProducts = localStorage.getItem('firewoodflow_products');
            if (savedProducts) {
                this.products = JSON.parse(savedProducts).map(p => this.normalizeProduct(p));
            }
            this.inventoryCount = this.products.length;
            this.totalValue = this.calculateTotalValue();

            const savedCustomers = localStorage.getItem('firewoodflow_customers');
            if (savedCustomers) {
                this.customers = JSON.parse(savedCustomers);
            }
            this.customerCount = this.customers.length;

            const savedOrders = localStorage.getItem('firewoodflow_orders');
            if (savedOrders) {
                // Items normalisieren: Alte Bestellungen (vor Einführung von
                // pricePerUnit/total oder ohne woodType) würden sonst "NaN €"
                // bzw. "(, 25 cm)" anzeigen.
                this.orders = JSON.parse(savedOrders).map(o => {
                    o.items = (o.items || []).map(item => ({
                        ...item,
                        productName: item.productName ?? item.name ?? '',
                        woodType: item.woodType ?? item.wood_type ?? '',
                        logLength: item.logLength ?? item.log_length ?? null,
                        quantity: parseFloat(item.quantity) || 0,
                        pricePerUnit: isFinite(parseFloat(item.pricePerUnit))
                            ? parseFloat(item.pricePerUnit)
                            : (isFinite(parseFloat(item.price_per_unit)) ? parseFloat(item.price_per_unit)
                                : (parseFloat(item.price) || 0))
                    }));
                    o.items.forEach(item => {
                        const t = parseFloat(item.total);
                        item.total = isFinite(t) ? t : item.quantity * item.pricePerUnit;
                    });
                    return o;
                });
            }
            this.ordersCount = this.orders.length;

            const savedExpenses = localStorage.getItem('firewoodflow_expenses');
            if (savedExpenses) {
                this.expenses = JSON.parse(savedExpenses);
            }

            const savedReservations = localStorage.getItem('firewoodflow_reservations');
            if (savedReservations) {
                this.reservations = JSON.parse(savedReservations).map(r => this.normalizeReservation(r));
            }

            const savedWaitlist = localStorage.getItem('firewoodflow_waitlist');
            if (savedWaitlist) {
                this.waitlist = JSON.parse(savedWaitlist).map(w => this.normalizeWaitlistEntry(w));
            }

            // Rueckwirkend fehlende Wareneinkaeufe erstellen
            await this.createMissingInventoryExpenses();

            // Urspruengliche Einkaufsmengen rueckwirkend aus Wareneinkaeufen ermitteln
            this.backfillInitialQuantities();

            // Bestehende Wareneinkaeufe mit Lagerorten reparieren
            await this.repairInventoryExpenseStorageLocations();

            // Heute Bestellungen berechnen (Array mit allen Auftraegen heute)
            const today = new Date().toISOString().split('T')[0];
            this.todayOrders = this.orders.filter(o => {
                const status = o.status || '';
                return o.deliveryDate === today && status !== 'abgeschlossen' && status !== 'storniert';
            }).sort((a, b) => {
                const timeA = a.deliveryTime || '00:00';
                const timeB = b.deliveryTime || '00:00';
                return timeA.localeCompare(timeB);
            });
        },

        calculateTotalValue() {
            // Berechnet den Gesamtwert des Lagers basierend auf Einkaufspreisen
            return this.products.reduce((sum, p) => {
                const price = parseFloat(p.price) || 0;
                const quantity = parseFloat(p.quantity) || 0;
                return sum + (price * quantity);
            }, 0);
        },

        // Drive Edition: Namensspender fuer Aufrufer-Kompatibilitaet.
        // Erzeugt ID/Timestamps; die lokalen Arrays + localStorage pflegt der Aufrufer.
        async saveToSupabase(table, data, userId) {
            const record = { ...data };
            if (!record.id) {
                record.id = crypto.randomUUID();
            }
            const now = new Date().toISOString();
            if (!record.created_at) record.created_at = now;
            record.updated_at = now;
            scheduleDriveSync();
            return record.id;
        },

        // Drive Edition: Status-Update passiert lokal im Aufrufer (statusUpdatedAt)
        async updateOrderStatusInSupabase(orderId, newStatus, userId) {
            scheduleDriveSync();
            return true;
        },

        // Drive Edition: Loeschen passiert lokal im Aufrufer
        async deleteFromSupabase(table, id, userId) {
            scheduleDriveSync();
            return true;
        },

        // Drive Edition: Firmeneinstellungen liegen in localStorage (saveCompanySettings)
        async saveCompanySettingsToSupabase() {
            scheduleDriveSync();
        },

        formatCurrency(value) {
            return new Intl.NumberFormat('de-DE', {
                style: 'currency',
                currency: 'EUR'
            }).format(value);
        },

        getStorageLocationName(index) {
            // Gibt den Lagerort-Namen mit eckigen Klammern zurück, z.B. "[Lager Nord] "
            if (index === undefined || index === null || !this.storageLocations[index]) {
                return '';
            }
            const location = this.storageLocations[index];
            const name = location.name || `Lager ${index + 1}`;
            return `[${name}] `;
        },

        storageLocationBadgeStyle(index) {
            const numeric = Number(index);
            const slot = Number.isInteger(numeric) ? Math.abs(numeric) : 0;
            const [from, to] = STORAGE_LOCATION_BADGE_COLORS[slot % STORAGE_LOCATION_BADGE_COLORS.length];
            return { background: `linear-gradient(135deg, ${from}, ${to})` };
        },

        formatDate(dateString) {
            if (!dateString) return '-';
            return new Date(dateString).toLocaleDateString('de-DE', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric'
            });
        },

        formatDateGerman(dateString) {
            if (!dateString) return '';
            const date = new Date(dateString);
            const today = new Date();
            const tomorrow = new Date(today);
            tomorrow.setDate(tomorrow.getDate() + 1);

            // Heute oder morgen?
            if (date.toDateString() === today.toDateString()) {
                return 'Heute';
            } else if (date.toDateString() === tomorrow.toDateString()) {
                return 'Morgen';
            }

            // Sonst deutsches Datum
            return date.toLocaleDateString('de-DE', {
                weekday: 'short',
                day: '2-digit',
                month: '2-digit'
            });
        },

        formatTime(timeString) {
            if (!timeString) return '';
            return timeString;
        },

        formatDateForCalendar(dateString) {
            if (!dateString) return '';
            const date = new Date(dateString);
            return date.toLocaleDateString('de-DE', {
                weekday: 'long',
                day: '2-digit',
                month: 'long',
                year: 'numeric'
            });
        },

        orderAppointmentAddress(order) {
            return this.isPickup(order)
                ? (this.storageLocations[order.storageLocationIndex]?.address || '')
                : (order.deliveryAddress || '');
        },

        openInCalendar(mode) {
            // Google Calendar URL öffnen - funktioniert für neue und bearbeitete Bestellungen
            const order = this.showEditOrder ? this.editingOrder : this.newOrder;
            const pickup = this.isPickup(order);
            const appointmentAddress = this.orderAppointmentAddress(order);
            
            if (!order.deliveryDate) {
                alert('Bitte wähle zuerst einen Termin.');
                return;
            }

            // Basis-Parameter für Google Calendar
            const baseUrl = 'https://calendar.google.com/calendar/render?action=TEMPLATE';
            
            // Titel der Veranstaltung
            const customerName = order.customerName || this.customers.find(c => c.id === order.customerId)?.name;
            const title = encodeURIComponent(pickup
                ? `🪵 Selbstabholung${customerName ? ` – ${customerName}` : ' – FireWoodFlow'}`
                : (customerName ? `🚚 Lieferung an ${customerName}` : '🚚 Lieferung - FireWoodFlow'));

            // Datum formatieren (YYYYMMDD oder YYYYMMDDTHHMMSSZ)
            const datePart = order.deliveryDate.replace(/-/g, '');
            
            let datesParam;
            if (order.deliveryTime) {
                // Mit Uhrzeit: 1 Stunde Dauer
                const startDateTime = `${datePart}T${order.deliveryTime.replace(':', '')}00`;
                // Endzeit = Start + 1 Stunde
                const [hours, mins] = order.deliveryTime.split(':');
                const endHours = String(Math.min(parseInt(hours) + 1, 23)).padStart(2, '0');
                const endDateTime = `${datePart}T${endHours}${mins}00`;
                datesParam = `dates=${startDateTime}/${endDateTime}`;
            } else {
                // Ganztägig
                datesParam = `dates=${datePart}/${datePart}`;
            }

            // Beschreibung mit Bestelldetails
            let description = encodeURIComponent('FireWoodFlow Bestellung\n');
            if (order.customerName || (this.customers && this.customers.find(c => c.id === order.customerId))) {
                const customerName = order.customerName || this.customers.find(c => c.id === order.customerId).name;
                description += encodeURIComponent(`Kunde: ${customerName}\n`);
            }
            if (appointmentAddress) {
                description += encodeURIComponent(`${pickup ? 'Abholort' : 'Lieferadresse'}: ${appointmentAddress}\n`);
            }
            if (order.items && order.items.length > 0) {
                description += encodeURIComponent('\nBestellung:\n');
                for (const item of order.items) {
                    description += encodeURIComponent(`${item.quantity} ${item.unit} ${item.productName} (${item.logLength}cm)\n`);
                }
            }
            if (order.total) {
                description += encodeURIComponent(`\nGesamtsumme: €${order.total.toFixed(2)}`);
            }

            const location = appointmentAddress ? `&location=${encodeURIComponent(appointmentAddress)}` : '';

            // URL zusammenbauen
            let calendarUrl = `${baseUrl}&text=${title}&${datesParam}&details=${description}${location}`;

            // In neuem Tab öffnen
            window.open(calendarUrl, '_blank');
        },

        // iCal/ICS Export - Funktioniert immer, keine OAuth nötig
        exportOrderAsIcs() {
            const order = this.showEditOrder ? this.editingOrder : this.newOrder;
            const pickup = this.isPickup(order);
            const appointmentAddress = this.orderAppointmentAddress(order);
            
            if (!order.deliveryDate) {
                alert('Bitte wähle zuerst einen Termin.');
                return;
            }

            // Kundenname ermitteln
            let customerName = order.customerName || 'Unbekannt';
            if (!order.customerName && order.customerId && this.customers) {
                const customer = this.customers.find(c => c.id === order.customerId);
                if (customer) customerName = customer.name;
            }

            // iCal Dateiinhalt erstellen
            const uid = `firewoodflow-order-${order.id || Date.now()}@firewoodflow`;
            const now = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
            
            // Startzeit berechnen
            let dtStart, dtEnd;
            if (order.deliveryTime) {
                // Mit Uhrzeit: 1 Stunde Dauer
                const [hours, mins] = order.deliveryTime.split(':');
                const startDate = order.deliveryDate.replace(/-/g, '');
                dtStart = `${startDate}T${hours}${mins}00`;
                
                const endHours = String(Math.min(parseInt(hours) + 1, 23)).padStart(2, '0');
                dtEnd = `${startDate}T${endHours}${mins}00`;
            } else {
                // Ganztägig
                const startDate = order.deliveryDate.replace(/-/g, '');
                dtStart = startDate;
                dtEnd = startDate;
            }

            // Beschreibung zusammenbauen
            let description = 'FireWoodFlow Bestellung\\n';
            description += `Kunde: ${customerName}\\n`;
            if (appointmentAddress) {
                description += `${pickup ? 'Abholort' : 'Lieferadresse'}: ${appointmentAddress}\\n`;
            }
            if (order.items && order.items.length > 0) {
                description += '\\nBestellung:\\n';
                for (const item of order.items) {
                    description += `${item.quantity} ${item.unit} ${item.productName} (${item.logLength}cm)\\n`;
                }
            }
            if (order.total) {
                description += `\\nGesamtsumme: €${order.total.toFixed(2)}`;
            }

            const location = appointmentAddress ? `LOCATION:${appointmentAddress}` : '';

            // iCal Content
            const icsContent = [
                'BEGIN:VCALENDAR',
                'VERSION:2.0',
                'PRODID:-//FireWoodFlow//Delivery Calendar//DE',
                'CALSCALE:GREGORIAN',
                'METHOD:PUBLISH',
                'X-WR-CALNAME:FireWoodFlow Lieferungen',
                'X-WR-TIMEZONE:Europe/Berlin',
                'BEGIN:VEVENT',
                `UID:${uid}`,
                `DTSTAMP:${now}`,
                `DTSTART:${dtStart}`,
                `DTEND:${dtEnd}`,
                `SUMMARY:${pickup ? '🪵 Selbstabholung –' : '🚚 Lieferung an'} ${customerName}`,
                location,
                `DESCRIPTION:${description}`,
                'URL:https://firewoodflow.de',
                'END:VEVENT',
                'END:VCALENDAR'
            ].join('\\r\\n');

            // Datei herunterladen
            const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            
            // Dateiname generieren
            const dateStr = order.deliveryDate.replace(/-/g, '_');
            link.setAttribute('download', `firewoodflow-lieferung-${dateStr}.ics`);
            
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        },

        formatDuration(seconds) {
            if (!seconds) return '-';
            const hours = Math.floor(seconds / 3600);
            const mins = Math.floor((seconds % 3600) / 60);
            if (hours > 0) {
                return `${hours}h ${mins}min`;
            }
            return `${mins} min`;
        },

        roundDeliveryCost(amount) {
            // Rundet den Betrag entsprechend der Einstellung
            switch (this.roundingMode) {
                case '10cent':
                    // Auf nächste 10 Cent aufrunden
                    return Math.ceil(amount * 10) / 10;
                case '50cent':
                    // Auf nächste 50 Cent aufrunden
                    return Math.ceil(amount * 2) / 2;
                case '1euro':
                    // Auf ganzen Euro aufrunden
                    return Math.ceil(amount);
                case 'exact':
                default:
                    // Exakter Betrag
                    return amount;
            }
        },

        async showDeliveryCost(customer) {
            this.selectedCustomer = customer;
            this.showDeliveryModal = true;
            this.loadingDistance = true;
            this.distanceError = '';
            this.distanceResult = null;

            // Prüfen ob beide Adressen vorhanden sind
            const fromAddress = this.deliveryFromAddress;
            if (!fromAddress || !customer.address) {
                this.distanceError = 'Bitte tragen Sie sowohl Startadresse (Firma oder Lager) als auch Kundenadresse ein.';
                this.loadingDistance = false;
                return;
            }

            try {
                console.log('=== Lieferkosten Berechnung ===');
                console.log('Von:', fromAddress);
                console.log('Nach:', customer.address);
                
                // Geocoding: Startadresse zu Koordinaten
                console.log('Geocode Startadresse...');
                const fromCoords = await this.geocodeAddress(fromAddress);
                console.log('Startkoordinaten:', fromCoords);
                
                if (!fromCoords) {
                    this.distanceError = 'Startadresse konnte nicht gefunden werden. Bitte Adresse überprüfen.';
                    this.loadingDistance = false;
                    return;
                }

                // Geocoding: Kundenadresse zu Koordinaten
                console.log('Geocode Kundenadresse...');
                const customerCoords = await this.geocodeAddress(customer.address);
                console.log('Kundenkoordinaten:', customerCoords);
                
                if (!customerCoords) {
                    this.distanceError = 'Kundenadresse konnte nicht gefunden werden. Bitte Adresse überprüfen.';
                    this.loadingDistance = false;
                    return;
                }

                // Route berechnen mit OSRM
                const route = await this.calculateRoute(fromCoords, customerCoords);
                
                // Google Maps URL mit KOORDINATEN statt Adress-Strings
                const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${fromCoords.lat},${fromCoords.lon}&destination=${customerCoords.lat},${customerCoords.lon}&travelmode=driving`;
                
                this.distanceResult = {
                    distance: route.distance, // in km
                    duration: route.duration, // in Sekunden
                    mapsUrl: googleMapsUrl,
                    isFallback: route.isFallback || false
                };

            } catch (error) {
                console.error('Fehler bei Entfernungsberechnung:', error);
                this.distanceError = 'Entfernung konnte nicht berechnet werden. Bitte versuchen Sie es später erneut.';
            } finally {
                this.loadingDistance = false;
            }
        },

        async saveDeliveryCosts() {
            try {
                if (!this.selectedCustomer || !this.distanceResult) {
                    alert('Keine Lieferkosten zum Speichern vorhanden.');
                    return;
                }

                // Berechne Lieferkosten basierend auf Einstellung
                const calculatedCost = this.roundDeliveryCost(
                    this.distanceResult.distance * this.costPerKm
                );

                if (this.showEditCustomer && this.editingCustomer?.id === this.selectedCustomer.id) {
                    this.editingCustomer.deliveryCosts = calculatedCost;
                    this.editingCustomer.actualDistanceKm = this.distanceResult.distance;
                    this.editingCustomer.distanceCalculatedAt = new Date().toISOString();
                    this.showDeliveryModal = false;
                }
            } catch (error) {
                console.error('Fehler beim Speichern:', error);
                alert('❌ Fehler beim Speichern der Lieferkosten.');
            }
        },

        async geocodeAddress(address) {
            // Prüfen ob es Koordinaten sind - unterstützt mehrere Formate:
            // Format 1: 49.006930°, 8.58789° (Punkt als Dezimaltrenner)
            // Format 2: 49,006930°, 8,58789° (Komma als Dezimaltrenner)
            // Format 3: 49.006930° N, 8.58789° O (mit Himmelsrichtung)
            // Format 4: 49,006930° N, 8,58789° O (Komma + Himmelsrichtung)
            // Format 5: 49.069348057006046, 8.587855863985201 (ohne Grad-Symbol)
            
            console.log('Geocode Address Input:', address);
            
            // WICHTIG: Koordinaten müssen mind. 4 Nachkommastellen haben oder Grad-Symbol
            // Sonst halten wir PLZ+Hausnummer (z.B. "76689,2") fälschlich für Koordinaten!
            
            // Regex für Koordinaten MIT Grad-Symbol (beliebig viele Nachkommastellen)
            const coordMatchWithDegree = address.match(
                /(\d+[,.]?\d*)°\s*[NS]?\s*,\s*(\d+[,.]?\d*)°\s*[OW]?\s*/i
            );
            
            // Regex für Koordinaten OHNE Grad-Symbol (aber mind. 4 Nachkommastellen für echten Koordinaten)
            const coordMatchDecimal = address.match(
                /^(\d{2}\.\d{4,})\s*,\s*(\d{1,2}\.\d{4,})$/i
            );
            
            const coordMatch = coordMatchWithDegree || coordMatchDecimal;
            
            if (coordMatch) {
                console.log('Koordinaten Match:', coordMatch);
                
                let lat = parseFloat(coordMatch[1].replace(',', '.'));
                let lon = parseFloat(coordMatch[2].replace(',', '.'));
                
                // Prüfen auf Himmelsrichtungen im Original-String
                const upperAddress = address.toUpperCase();
                
                // Süd oder West macht Koordinate negativ
                if (upperAddress.includes('S') && !upperAddress.includes('N')) {
                    lat = -Math.abs(lat);
                } else {
                    lat = Math.abs(lat); // Nord ist positiv
                }
                
                if (upperAddress.includes('W') && !upperAddress.includes('O') && !upperAddress.includes('E')) {
                    lon = -Math.abs(lon);
                } else {
                    lon = Math.abs(lon); // Ost ist positiv
                }
                
                // Validierung: Deutschland liegt bei ca. 47-55°N, 5-16°E
                if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
                    console.error('Ungültige Koordinaten:', lat, lon);
                    return null;
                }
                
                console.log('Koordinaten erkannt:', lat, lon);
                return {
                    lat: lat,
                    lon: lon
                };
            }
            
            console.log('Keine Koordinaten erkannt, versuche Geocoding...');
            // Normale Adresse - Geocoding über Nominatim
            const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1&addressdetails=1`;
            
            const response = await fetch(url, {
                headers: {
                    'Accept-Language': 'de',
                    'User-Agent': 'FireWoodFlow/1.0'
                }
            });
            
            if (!response.ok) return null;
            
            const data = await response.json();
            console.log('Geocoding Result:', data);
            
            if (data.length === 0) return null;
            
            return {
                lat: parseFloat(data[0].lat),
                lon: parseFloat(data[0].lon)
            };
        },

        async calculateRoute(from, to) {
            // OSRM Routing API (kostenlos, OpenStreetMap)
            // OSRM snapt automatisch zur nächsten befahrbaren Straße!
            // WICHTIG: OSRM erwartet Format: lon,lat (Longitude zuerst!)
            
            // Validiere Koordinaten
            if (!from || !to || 
                typeof from.lat !== 'number' || typeof from.lon !== 'number' ||
                typeof to.lat !== 'number' || typeof to.lon !== 'number') {
                console.error('Ungültige Koordinaten:', from, to);
                throw new Error('Ungültige Koordinaten');
            }
            
            const url = `https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=false`;
            
            console.log('Berechne Route:', from, '→', to);
            console.log('URL:', url);
            
            try {
                const response = await fetch(url, { timeout: 10000 });
                
                if (!response.ok) {
                    const errorText = await response.text();
                    console.error('OSRM Response:', response.status, errorText);
                    throw new Error(`OSRM API Fehler: ${response.status}`);
                }
                
                const data = await response.json();
                
                if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
                    // Fallback: Luftlinien-Entfernung wenn keine Route gefunden
                    console.warn('Keine Route gefunden, verwende Luftlinie');
                    const distance = this.calculateHaversineDistance(from.lat, from.lon, to.lat, to.lon);
                    return {
                        distance: distance,
                        duration: distance * 60, // Schätzung: 1 km ≈ 1 min
                        isFallback: true
                    };
                }
                
                const route = data.routes[0];
                
                console.log('Route gefunden:', route.distance / 1000, 'km');
                
                return {
                    distance: route.distance / 1000, // Meter → km
                    duration: route.duration // Sekunden
                };
            } catch (error) {
                console.error('Fehler bei Routenberechnung:', error);
                
                // Fallback: Luftlinien-Entfernung
                const distance = this.calculateHaversineDistance(from.lat, from.lon, to.lat, to.lon);
                return {
                    distance: distance,
                    duration: distance * 60,
                    isFallback: true,
                    errorMessage: error.message
                };
            }
        },

        calculateHaversineDistance(lat1, lon1, lat2, lon2) {
            // Haversine Formel für Luftlinien-Entfernung
            const R = 6371; // Erdradius in km
            const dLat = (lat2 - lat1) * Math.PI / 180;
            const dLon = (lon2 - lon1) * Math.PI / 180;
            const a = 
                Math.sin(dLat/2) * Math.sin(dLat/2) +
                Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                Math.sin(dLon/2) * Math.sin(dLon/2);
            const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
            const distance = R * c;
            
            console.log('Luftlinien-Entfernung:', distance.toFixed(1), 'km');
            return distance;
        },

        // Einkaufspreis aus dem Formular: bei Gesamtpreis auf die Einkaufsmenge umrechnen
        productPriceFromForm(product, isEditing = false) {
            const storedPrice = parseFloat(product.price) || 0;
            if (product.priceInputMode !== 'total') return storedPrice;
            const quantity = parseFloat(product.quantity) || 0;
            // Beim Bearbeiten bezieht sich der Gesamtpreis auf die ursprünglich eingekaufte Menge,
            // nicht auf den aktuellen (durch Verkäufe eventuell reduzierten) Lagerbestand.
            const purchaseQuantity = isEditing
                ? (parseFloat(product.initialQuantity ?? product.initial_quantity) || quantity)
                : quantity;
            const total = parseFloat(product.totalPrice);
            if (!Number.isFinite(total) || purchaseQuantity <= 0) return storedPrice;
            return Math.round((total / purchaseQuantity) * 100) / 100;
        },

        // Haupt-Scheitlänge aufnehmen und ihre Menge als Restmenge berechnen
        syncNewProductSplits() {
            const product = this.newProduct;
            if (!product || product.logLength === '' || product.logLength == null) return;
            if (!product.quantitySplits) product.quantitySplits = {};
            const splits = product.quantitySplits;
            const primary = String(product.logLength);
            const total = parseFloat(product.quantity) || 0;
            let assigned = 0;
            Object.keys(splits).forEach(length => {
                if (length !== primary) {
                    assigned += parseFloat(splits[length]?.quantity) || 0;
                }
            });
            const remaining = Math.max(0, Math.round((total - assigned) * 100) / 100);
            if (splits[primary]) {
                splits[primary].quantity = remaining;
            } else {
                splits[primary] = { quantity: remaining };
            }
        },

        // Produkt Methoden
        async addProduct() {
            try {
                // Validierung
                if (!this.newProduct.name || !this.newProduct.name.trim()) {
                    alert('Bitte geben Sie einen Produktnamen ein.');
                    return;
                }

                if (this.newProduct.quantity < 0) {
                    alert('Die Menge darf nicht negativ sein.');
                    return;
                }

                this.syncNewProductSplits();
                const purchasePrice = this.productPriceFromForm(this.newProduct);

                // Produkt erstellen
                const product = {
                    name: this.newProduct.name.trim(),
                    quantity: parseFloat(this.newProduct.quantity) || 0,
                    initial_quantity: parseFloat(this.newProduct.quantity) || 0, // ursprünglich eingekaufte Menge (unverändert)
                    unit: this.newProduct.unit,
                    wood_type: this.newProduct.woodType,
                    log_length: parseInt(this.newProduct.logLength) || 25,
                    dryness: this.newProduct.dryness,
                    price: purchasePrice,
                    price_lengths: this.newProduct.priceLengths || {},
                    storage_location_index: this.newProduct.storageLocationIndex !== undefined ? this.newProduct.storageLocationIndex : null,
                    purchase_date: this.newProduct.purchaseDate || new Date().toISOString().split('T')[0],
                    notes: (this.newProduct.notes || '').trim(),
                    // Neue Felder
                    product_type: this.newProduct.productType || 'Brennholz',
                    purchase_price: purchasePrice,
                    price_input_mode: this.newProduct.priceInputMode || 'unit',
                    quantity_splits: this.newProduct.quantitySplits || {}
                };
                
                console.log('Erstelle Produkt:', product);
                
                // Drive Edition: Lokal speichern
                product.id = crypto.randomUUID();
                product.created_at = new Date().toISOString();
                product.updated_at = product.created_at;
                const normalizedProduct = this.normalizeProduct(product);
                this.products.push(normalizedProduct);
                console.log('✓ Produkt lokal gespeichert');
                
                // Automatisch Ausgabe für Wareneinkauf erstellen
                await this.createInventoryExpense(normalizedProduct, null);
                
                this.inventoryCount = this.products.length;
                this.totalValue = this.calculateTotalValue();
                
                this.saveProducts();
                scheduleDriveSync();
                
                // Formular vollständig zurücksetzen
                this.showAddProduct = false;
                this.newProduct = emptyNewProduct();
                
                alert('✓ Produkt erfolgreich gespeichert!');
            } catch (error) {
                console.error('Fehler beim Speichern:', error);
                console.error('Error details:', error.message, error.details, error.hint);
                alert('❌ Fehler beim Speichern des Produkts: ' + error.message + (error.details ? '\n' + JSON.stringify(error.details) : ''));
            }
        },

        editProduct(product) {
            // Sicherstellen dass inventorySettings VOLLSTÄNDIG initialisiert ist BEVOR wir editingProduct setzen
            if (!this.inventorySettings) {
                this.inventorySettings = {};
            }
            if (!this.inventorySettings.productTypes) {
                this.inventorySettings.productTypes = ['Brennholz', 'Anzündholz'];
            }
            if (!this.inventorySettings.woodTypes) {
                this.inventorySettings.woodTypes = ['Buche', 'Eiche', 'Birke', 'Fichte', 'Kiefer', 'Esche', 'Ahorn', 'Gemischt'];
            }
            if (!this.inventorySettings.drynessLevels) {
                this.inventorySettings.drynessLevels = [
                    { key: 'frisch', label: 'Frisch (< 1 Jahr)' },
                    { key: 'lufttrocken', label: 'Lufttrocken (1-2 Jahre)' },
                    { key: 'ofentrocken', label: 'Ofentrocken' }
                ];
            }
            if (!this.inventorySettings.logLengths || this.inventorySettings.logLengths.length === 0) {
                this.inventorySettings.logLengths = [25, 33, 50, 100];
            }
            
            // LOKALE KOPIE von logLengths für die Iteration (vermeidet Vue Reaktivitäts-Probleme)
            const logLengths = [...this.inventorySettings.logLengths];
            
            // priceLengths VORBEREITEN bevor wir editingProduct setzen
            const priceLengths = {};
            logLengths.forEach(length => {
                const existingPrice = product.price_lengths && product.price_lengths[length];
                priceLengths[length] = {
                    srm: existingPrice?.srm ?? '',
                    rm: existingPrice?.rm ?? ''
                };
            });
            
            // quantitySplits VORBEREITEN (bereits vorhandene Scheitlängen laden) und
            // auf den AKTUELLEN Lagerbestand skalieren (nicht die alte Einkaufs-Aufteilung zeigen)
            const quantitySplits = {};
            if (product.quantity_splits) {
                // Von Datenbank (snake_case)
                Object.keys(product.quantity_splits).forEach(length => {
                    quantitySplits[length] = {
                        quantity: product.quantity_splits[length].quantity || 0
                    };
                });
            } else if (product.quantitySplits) {
                // Von localStorage (camelCase)
                Object.keys(product.quantitySplits).forEach(length => {
                    quantitySplits[length] = {
                        quantity: product.quantitySplits[length].quantity || 0
                    };
                });
            }
            
            // Aufteilung an aktuellen Bestand anpassen: Summe der Split-Mengen auf
            // die aktuelle quantity skalieren (Proportional-Verteilung, auf 2 Stellen gerundet)
            const splitKeys = Object.keys(quantitySplits);
            const currentQuantity = parseFloat(product.quantity) || 0;
            if (splitKeys.length > 0) {
                const oldSum = splitKeys.reduce((sum, length) => sum + (parseFloat(quantitySplits[length].quantity) || 0), 0);
                if (oldSum > 0 && Math.abs(oldSum - currentQuantity) > 0.005) {
                    splitKeys.forEach((length, idx) => {
                        if (idx === splitKeys.length - 1) {
                            // Letzte Scheitlänge nimmt Rest, damit die Summe exakt stimmt
                            const assigned = splitKeys.slice(0, -1).reduce((s, l) => s + (parseFloat(quantitySplits[l].quantity) || 0), 0);
                            quantitySplits[length].quantity = Math.max(0, Math.round((currentQuantity - assigned) * 100) / 100);
                        } else {
                            quantitySplits[length].quantity = Math.round((quantitySplits[length].quantity / oldSum * currentQuantity) * 100) / 100;
                        }
                    });
                }
            }
            
            // Gesamtpreis für die Anzeige aus dem gespeicherten Einkaufspreis rekonstruieren
            const purchaseQuantity = parseFloat(product.initial_quantity ?? product.initialQuantity ?? product.quantity) || 0;
            const storedPrice = parseFloat(product.price) || 0;
            const editPriceInputMode = product.price_input_mode || product.priceInputMode || 'unit';

            // Produkt zum Bearbeiten laden - ALLES auf einmal um Vue Reaktivität korrekt zu triggeren
            this.editingProduct = { 
                ...product,
                woodType: product.wood_type || '',
                logLength: product.log_length || 25,
                priceLengths: priceLengths,  // ← Bereits vollständig initialisiert
                quantitySplits: quantitySplits,  // ← Bereits vollständig initialisiert
                // Felder aus Datenbank-Schema mappingen
                productType: product.product_type || 'Brennholz',
                purchasePrice: storedPrice,
                priceInputMode: editPriceInputMode,
                totalPrice: Math.round(storedPrice * purchaseQuantity * 100) / 100
            };
            
            this.showEditProduct = true;
        },

        async saveProduct() {
            try {
                // Validierung
                if (!this.editingProduct.name || !this.editingProduct.name.trim()) {
                    alert('Bitte geben Sie einen Produktnamen ein.');
                    return;
                }

                if (this.editingProduct.quantity < 0) {
                    alert('Die Menge darf nicht negativ sein.');
                    return;
                }

                console.log('Speichere Produkt-Änderungen:', this.editingProduct);

                // Index des Produkts finden
                const index = this.products.findIndex(p => p.id === this.editingProduct.id);
                
                const editPurchasePrice = this.productPriceFromForm(this.editingProduct, true);

                if (index !== -1) {
                // Aktualisiertes Produkt vorbereiten
                const updatedProductData = {
                    name: this.editingProduct.name.trim(),
                    quantity: parseFloat(this.editingProduct.quantity) || 0,
                    unit: this.editingProduct.unit,
                    wood_type: this.editingProduct.woodType,
                    log_length: parseInt(this.editingProduct.logLength) || 25,
                    dryness: this.editingProduct.dryness,
                    price: editPurchasePrice,
                    price_lengths: this.editingProduct.priceLengths || {},
                    storage_location_index: this.editingProduct.storageLocationIndex !== undefined ? this.editingProduct.storageLocationIndex : null,
                    purchase_date: this.editingProduct.purchaseDate || this.editingProduct.purchase_date || new Date().toISOString().split('T')[0],
                    notes: (this.editingProduct.notes || '').trim(),
                    // Neue Felder
                    product_type: this.editingProduct.productType || 'Brennholz',
                    purchase_price: editPurchasePrice,
                    price_input_mode: this.editingProduct.priceInputMode || 'unit',
                    quantity_splits: this.editingProduct.quantitySplits || {}
                };

                // Drive Edition: lokal aktualisieren
                    scheduleDriveSync();
                    
                    // Lokal aktualisieren (normalize spiegelt snake_case → camelCase für die UI)
                    const updatedProduct = this.normalizeProduct({
                        ...this.products[index],
                        ...updatedProductData,
                        updatedAt: new Date().toISOString()
                    });

                    // Array kopieren um Reaktivität sicherzustellen
                    const updatedProducts = [...this.products];
                    updatedProducts[index] = updatedProduct;
                    this.products = updatedProducts;
                    
                    // Stats aktualisieren
                    this.inventoryCount = this.products.length;
                    this.totalValue = this.calculateTotalValue();

                    console.log('Produkt aktualisiert:', updatedProduct);
                    
                    // In localStorage speichern
                    this.saveProducts();

                    // Modal schließen
                    setTimeout(() => {
                        this.showEditProduct = false;
                        this.editingProduct = null;
                    }, 100);

                    alert('✓ Produkt erfolgreich aktualisiert!');
                } else {
                    throw new Error('Produkt nicht gefunden');
                }

            } catch (error) {
                console.error('Fehler beim Speichern:', error);
                alert('❌ Fehler beim Speichern: ' + error.message);
            }
        },

        openProductDetails(product) {
            this.detailProduct = this.normalizeProduct({ ...product });
            this.showProductDetails = true;
        },

        hasLengthPrices(product) {
            return !!(product && product.priceLengths &&
                Object.values(product.priceLengths).some(pr => pr && (parseFloat(pr.rm) || parseFloat(pr.srm))));
        },

        async deleteProduct(product) {
            if (confirm('Möchtest du "' + product.name + '" wirklich löschen?')) {
                // Drive Edition: Lokal löschen
                this.products = this.products.filter(p => p.id !== product.id);
                this.inventoryCount = this.products.length;
                this.totalValue = this.calculateTotalValue();
                this.saveProducts();
                scheduleDriveSync();
            }
        },
        
        saveProducts() {
            localStorage.setItem('firewoodflow_products', JSON.stringify(this.products));
            scheduleDriveSync();
        },
        
        // Scheitlängen-Aufteilung Methoden (NEU)
        addQuantitySplit(length) {
            if (!length) return;
            this.syncNewProductSplits();
            if (this.newProduct.quantitySplits[length]) return;
            
            // Zusätzliche Scheitlänge mit 0 Menge hinzufügen
            this.newProduct.quantitySplits[length] = {
                quantity: 0
            };
            
            console.log('Scheitlänge hinzugefügt:', length, 'cm');
        },
        
        removeQuantitySplit(length) {
            if (String(length) === String(this.newProduct.logLength)) {
                alert('Die Haupt-Scheitlänge kann nicht entfernt werden. Ändere stattdessen die Scheitlänge oben.');
                return;
            }
            if (Object.keys(this.newProduct.quantitySplits).length <= 1) {
                alert('Mindestens eine Scheitlänge muss vorhanden sein.');
                return;
            }
            
            delete this.newProduct.quantitySplits[length];
            this.syncNewProductSplits();
            console.log('Scheitlänge entfernt:', length, 'cm');
        },
        
        addEditQuantitySplit(length) {
            if (!length || this.editingProduct.quantitySplits[length]) return;
            
            // Neue Scheitlänge mit 0 Menge hinzufügen
            this.editingProduct.quantitySplits[length] = {
                quantity: 0
            };
            
            console.log('Scheitlänge hinzugefügt:', length, 'cm');
        },
        
        removeEditQuantitySplit(length) {
            if (Object.keys(this.editingProduct.quantitySplits).length <= 1) {
                alert('Mindestens eine Scheitlänge muss vorhanden sein.');
                return;
            }
            
            delete this.editingProduct.quantitySplits[length];
            console.log('Scheitlänge entfernt:', length, 'cm');
        },

        // Kunden Methoden
        async addCustomer() {
            console.log('=== addCustomer aufgerufen ===');
            console.log('newCustomer:', this.newCustomer);
            
            try {
                // Validierung
                if (!this.newCustomer.name || !this.newCustomer.name.trim()) {
                    alert('Bitte geben Sie einen Namen ein.');
                    return;
                }

                const customer = {
                    name: this.newCustomer.name.trim(),
                    address: (this.newCustomer.address || '').trim(),
                    phone: (this.newCustomer.phone || '').trim(),
                    email: (this.newCustomer.email || '').trim(),
                    notes: (this.newCustomer.notes || '').trim(),
                    preferred_storage_location_index: this.validStorageLocationIndex(this.newCustomer.preferredStorageLocationIndex),
                    ...this.customerOrderPreferences(this.newCustomer)
                };

                console.log('Erstelle Kunde:', customer);
                
                // Drive Edition: Lokal speichern
                customer.id = crypto.randomUUID();
                customer.created_at = new Date().toISOString();
                customer.updated_at = customer.created_at;
                customer.deliveryCosts = this.newCustomer.deliveryCosts || 0;
                customer.broadcastConsent = false;
                customer.broadcastConsentAt = '';
                customer.broadcastConsentMethod = '';
                customer.broadcastConsentNote = '';
                customer.broadcastConsentRequestedAt = '';
                customer.broadcastConsentRevokedAt = '';
                customer.broadcastLastSentAt = '';
                this.customers.push(customer);
                console.log('✓ Kunde lokal gespeichert');
                
                this.customerCount = this.customers.length;
                
                this.saveCustomers();
                scheduleDriveSync();

                // Formular zurücksetzen
                this.newCustomer = emptyCustomer();

                // Modal schließen mit kleiner Verzögerung damit Alert zuerst kommt
                setTimeout(() => {
                    this.showAddCustomer = false;
                }, 100);
                
                alert('✓ Kunde erfolgreich gespeichert!');
                
            } catch (error) {
                console.error('Fehler beim Speichern:', error);
                console.error('Error Stack:', error.stack);
                alert('❌ Fehler beim Speichern des Kunden: ' + error.message);
            }
        },

        // Neuer Kunde aus Bestellung heraus anlegen
        async addCustomerFromOrder() {
            console.log('=== addCustomerFromOrder aufgerufen ===');
            
            try {
                // Validierung
                if (!this.newCustomer.name || !this.newCustomer.name.trim()) {
                    alert('Bitte geben Sie einen Namen ein.');
                    return;
                }
                if (!this.newCustomer.address || !this.newCustomer.address.trim()) {
                    alert('Bitte geben Sie eine Adresse ein.');
                    return;
                }

                const customer = {
                    name: this.newCustomer.name.trim(),
                    address: (this.newCustomer.address || '').trim(),
                    phone: (this.newCustomer.phone || '').trim(),
                    email: (this.newCustomer.email || '').trim(),
                    notes: (this.newCustomer.notes || '').trim(),
                    deliveryCosts: this.newCustomer.deliveryCosts || 0,
                    preferred_storage_location_index: this.validStorageLocationIndex(this.newCustomer.preferredStorageLocationIndex),
                    ...this.customerOrderPreferences(this.newCustomer)
                };

                console.log('Erstelle Kunde für Bestellung:', customer);
                
                // Drive Edition: Lokal speichern
                customer.id = crypto.randomUUID();
                customer.created_at = new Date().toISOString();
                customer.updated_at = customer.created_at;
                this.customers.push(customer);
                console.log('✓ Kunde lokal gespeichert');
                
                this.customerCount = this.customers.length;
                
                this.saveCustomers();
                scheduleDriveSync();

                // Kunde automatisch für die Bestellung auswählen
                this.newOrder.customerId = customer.id;
                this.selectCustomerForOrder(customer);

                // Formular zurücksetzen
                this.newCustomer = emptyCustomer();

                // Modal schließen
                this.showAddCustomerFromOrder = false;
                
                alert('✓ Kunde erstellt und für Bestellung ausgewählt!');
                
            } catch (error) {
                console.error('Fehler beim Speichern:', error);
                console.error('Error Stack:', error.stack);
                alert('❌ Fehler beim Speichern des Kunden: ' + error.message);
            }
        },

        closeAddCustomerFromOrder() {
            // Formular zurücksetzen ohne zu speichern
            this.newCustomer = emptyCustomer();
            this.showAddCustomerFromOrder = false;
        },

        editCustomer(customer) {
            // Kunde zum Bearbeiten laden
            this.editingCustomer = { 
                ...customer,
                ...this.customerOrderPreferences(customer),
                preferredStorageLocationIndex: this.validStorageLocationIndex(customer.preferred_storage_location_index) ?? ''
            };
            this.showEditCustomer = true;
        },

        // Nächste Bestellung eines Kunden vorhersagen (auch außerhalb der Detailansicht)
        customerNextOrderPrediction(customer) {
            if (!customer) return null;

            const customerOrders = this.orders
                .filter(o => o.customerId === customer.id && o.status !== 'storniert')
                .sort((a, b) => new Date(a.deliveryDate) - new Date(b.deliveryDate));

            if (customerOrders.length < 2) return null;

            const intervals = [];
            for (let i = 1; i < customerOrders.length; i++) {
                const daysDiff = (new Date(customerOrders[i].deliveryDate) - new Date(customerOrders[i - 1].deliveryDate)) / (1000 * 60 * 60 * 24);
                intervals.push(daysDiff);
            }
            const avgInterval = intervals.reduce((sum, i) => sum + i, 0) / intervals.length;

            const lastOrder = customerOrders[customerOrders.length - 1];
            const lastOrderDate = new Date(lastOrder.deliveryDate);
            const predictedDate = new Date(lastOrderDate);
            predictedDate.setDate(predictedDate.getDate() + Math.round(avgInterval));

            const customerDays = Number(customer.reminderDaysBefore);
            const reminderDays = Number.isFinite(customerDays) && customerDays > 0
                ? customerDays
                : (this.reminderSettings.daysBeforeReminder || 30);
            const reminderDate = new Date(predictedDate);
            reminderDate.setDate(reminderDate.getDate() - reminderDays);

            return {
                avgIntervalDays: Math.round(avgInterval),
                lastOrderDate,
                predictedDate,
                reminderDate,
                shouldRemindNow: new Date() >= reminderDate && new Date() < predictedDate
            };
        },

        customerReminderSettings(customer) {
            return {
                enabled: !!customer?.reminderEnabled,
                daysBeforeReminder: Number(customer?.reminderDaysBefore) || 30,
                viaWhatsApp: customer?.reminderViaWhatsApp !== false,
                customMessage: ''
            };
        },

        showCustomerDetails(customer) {
            // Kunden-Detailansicht öffnen
            this.selectedCustomer = customer;
            this.reminderSettings = this.customerReminderSettings(customer);
            this.customerOrdersFilter = 'all';
            this.showCustomerDetailsModal = true;
        },

        saveCustomerReminderSettings() {
            const customer = this.selectedCustomer;
            if (!customer) return;
            const index = this.customers.findIndex(c => c.id === customer.id);
            if (index === -1) return;
            const updated = {
                ...this.customers[index],
                reminderEnabled: !!this.reminderSettings.enabled,
                reminderDaysBefore: Number(this.reminderSettings.daysBeforeReminder) || 30,
                reminderViaWhatsApp: this.reminderSettings.viaWhatsApp !== false,
                updatedAt: new Date().toISOString()
            };
            const updatedCustomers = [...this.customers];
            updatedCustomers[index] = updated;
            this.customers = updatedCustomers;
            this.selectedCustomer = updated;
            this.saveCustomers();
        },

        dismissCustomerOrderReminder(item) {
            if (!item?.customer) return;
            const index = this.customers.findIndex(c => c.id === item.customer.id);
            if (index === -1) return;
            const updated = {
                ...this.customers[index],
                reminderDismissedFor: item.key,
                updatedAt: new Date().toISOString()
            };
            const updatedCustomers = [...this.customers];
            updatedCustomers[index] = updated;
            this.customers = updatedCustomers;
            if (this.selectedCustomer?.id === updated.id) this.selectedCustomer = updated;
            this.saveCustomers();
        },

        getStatusLabel(status) {
            const labels = {
                neu: '🆕 Neu',
                bestaetigt: '✓ Bestätigt',
                in_lieferung: '🚚 In Lieferung',
                abgeschlossen: '✅ Abgeschlossen',
                storniert: '❌ Storniert'
            };
            return labels[status] || status;
        },

        async saveCustomer() {
            try {
                // Validierung
                if (!this.editingCustomer.name || !this.editingCustomer.name.trim()) {
                    alert('Bitte geben Sie einen Namen ein.');
                    return;
                }

                console.log('Speichere Änderungen:', this.editingCustomer);

                // Index des Kunden finden
                const index = this.customers.findIndex(c => c.id === this.editingCustomer.id);
                
                if (index !== -1) {
                    // Aktualisierten Kunden vorbereiten
                    const updatedCustomerData = {
                        name: this.editingCustomer.name.trim(),
                        address: (this.editingCustomer.address || '').trim(),
                        phone: (this.editingCustomer.phone || '').trim(),
                        email: (this.editingCustomer.email || '').trim(),
                        notes: (this.editingCustomer.notes || '').trim(),
                        delivery_costs: this.editingCustomer.deliveryCosts || 0,
                        preferred_storage_location_index: this.validStorageLocationIndex(this.editingCustomer.preferredStorageLocationIndex),
                        ...this.customerOrderPreferences(this.editingCustomer),
                        broadcastConsent: !!this.editingCustomer.broadcastConsent,
                        broadcastConsentAt: this.editingCustomer.broadcastConsent
                            ? (this.editingCustomer.broadcastConsentAt || new Date().toISOString().split('T')[0])
                            : (this.editingCustomer.broadcastConsentAt || ''),
                        broadcastConsentMethod: this.editingCustomer.broadcastConsentMethod || '',
                        broadcastConsentNote: (this.editingCustomer.broadcastConsentNote || '').trim(),
                        broadcastConsentRevokedAt: this.editingCustomer.broadcastConsentRevokedAt || '',
                        broadcastLastSentAt: this.editingCustomer.broadcastLastSentAt || ''
                    };

                // Drive Edition: lokal speichern
                    scheduleDriveSync();
                    
                    // Lokal aktualisieren
                    const updatedCustomer = {
                        ...this.customers[index],
                        ...updatedCustomerData,
                        deliveryCosts: this.editingCustomer.deliveryCosts || 0,
                        actualDistanceKm: this.editingCustomer.actualDistanceKm,
                        distanceCalculatedAt: this.editingCustomer.distanceCalculatedAt,
                        updatedAt: new Date().toISOString()
                    };

                    // Einwilligung gerade entzogen? Widerrufsdatum festhalten (Nachweis)
                    if (this.customers[index].broadcastConsent && !updatedCustomerData.broadcastConsent && !updatedCustomer.broadcastConsentRevokedAt) {
                        updatedCustomer.broadcastConsentRevokedAt = new Date().toISOString();
                    }

                    // Array kopieren um Reaktivität sicherzustellen
                    const updatedCustomers = [...this.customers];
                    updatedCustomers[index] = updatedCustomer;
                    this.customers = updatedCustomers;

                    console.log('Kunde aktualisiert:', updatedCustomer);
                    
                    // In localStorage speichern
                    this.saveCustomers();

                    // Modal schließen
                    setTimeout(() => {
                        this.showEditCustomer = false;
                        this.editingCustomer = null;
                    }, 100);

                    alert('✓ Kunde erfolgreich aktualisiert!');
                } else {
                    throw new Error('Kunde nicht gefunden');
                }

            } catch (error) {
                console.error('Fehler beim Speichern:', error);
                alert('❌ Fehler beim Speichern: ' + error.message);
            }
        },

        toggleCustomerActions(customerId) {
            this.expandedCustomerId = this.expandedCustomerId === customerId ? null : customerId;
            this.showCustomerContact = false;
        },

        async deleteCustomer(customer) {
            if (confirm('Möchtest du "' + customer.name + '" wirklich löschen?')) {
                // Drive Edition: Lokal löschen
                this.customers = this.customers.filter(c => c.id !== customer.id);
                if (this.expandedCustomerId === customer.id) this.toggleCustomerActions(customer.id);
                if (this.editingCustomer?.id === customer.id) {
                    this.showEditCustomer = false;
                    this.editingCustomer = null;
                }
                this.customerCount = this.customers.length;
                this.saveCustomers();
                scheduleDriveSync();
                alert('✓ Kunde gelöscht.');
            }
        },
        
        saveCustomers() {
            localStorage.setItem('firewoodflow_customers', JSON.stringify(this.customers));
            scheduleDriveSync();
        },

        customerOrderPreferences(customer) {
            const length = Number(customer?.preferredLogLength);
            const amount = Number(customer?.discountAmount);
            return {
                preferredLogLength: this.inventorySettings.logLengths.includes(length) ? length : '',
                discountAmount: Number.isFinite(amount) && amount > 0 ? amount : 0,
                discountType: customer?.discountType === 'per_srm' ? 'per_srm' : 'fixed'
            };
        },

        customerOrderLogLength(customer) {
            const lengths = this.inventorySettings.logLengths;
            return this.customerOrderPreferences(customer).preferredLogLength || (lengths.includes(100) ? 100 : (lengths[0] ?? ''));
        },

        applyCustomerDiscount(order, customer) {
            const { discountAmount, discountType } = this.customerOrderPreferences(customer);
            order.discount = discountType === 'fixed' ? discountAmount : 0;
            order.discountPerSrm = discountType === 'per_srm' ? discountAmount : 0;
        },

        isPickup(order) {
            return order.fulfillmentMethod === 'pickup';
        },

        fulfillmentFields(order) {
            const pickup = this.isPickup(order);
            return {
                fulfillmentMethod: pickup ? 'pickup' : 'delivery',
                deliveryAddress: pickup ? '' : (order.deliveryAddress || '').trim(),
                deliveryCosts: pickup ? 0 : (Number(order.deliveryCosts) || 0)
            };
        },

        calculateDiscountedTotal(order, subtotal) {
            if (order.discountPerSrm > 0) {
                const volumeRM = order.items.reduce((sum, item) => sum + this.mengeInRM(item.quantity, item.unit), 0);
                order.discount = Math.round(this.rmInUnit(volumeRM, 'SRM') * order.discountPerSrm * 100) / 100;
            }
            return Math.max(0, subtotal + this.fulfillmentFields(order).deliveryCosts - (Number(order.discount) || 0));
        },

        setOrderDiscountManually(order) {
            order.discountPerSrm = 0;
            this.calculateOrderTotals();
        },

        // Bestell-Methoden
        selectCustomerForOrder(customer) {
            this.newOrder.customerId = customer?.id ?? '';
            this.newOrder.customerName = customer?.name ?? '';
            this.newOrder.customerAddress = customer?.address ?? '';
            this.newOrder.deliveryAddress = this.newOrder.customerAddress;
            this.newOrder.deliveryCosts = Number(customer?.deliveryCosts) || 0;
            this.newOrderItemLogLength = this.customerOrderLogLength(customer);
            this.applyCustomerDiscount(this.newOrder, customer);
            this.calculateOrderTotals();
        },

        addProductToOrder(product) {
            if (product && product.id) {
                // Prüfen ob Produkt bereits in Bestellung
                const existingItem = this.newOrder.items.find(item => item.productId === product.id);
                
                if (existingItem) {
                    alert('Dieses Produkt wurde bereits hinzugefügt. Bitte ändere die Menge direkt in der Liste.');
                    return;
                }
                
                // Neues Item mit Standard-Menge 1
                this.newOrder.items.push({
                    id: Date.now().toString() + Math.random().toString().slice(2, 7),
                    productId: product.id,
                    productName: product.name,
                    quantity: 1,
                    unit: product.unit,
                    pricePerUnit: product.price,
                    priceUnit: product.priceUnit || product.unit,
                    total: product.price
                });
            }
            
            this.calculateOrderTotals();
            console.log('Produkt hinzugefügt:', product.name);
        },

        addProductToOrderWithQuantity(isEditing = false) {
            // Menge, Einheit und Scheitlänge aus den reaktiven Werten lesen
            const quantity = isEditing ? this.editOrderItemQuantity : this.newOrderItemQuantity;
            const orderUnit = isEditing ? this.editOrderItemUnit : this.newOrderItemUnit;
            const logLength = isEditing ? this.editOrderItemLogLength : this.newOrderItemLogLength;
            
            // Produkt-Select ID bestimmen
            const selectId = isEditing ? 'editOrderProductSelect' : 'orderProductSelect';
            const selectInput = document.getElementById(selectId);
            
            if (!selectInput || !selectInput.value) {
                alert('Bitte wähle ein Produkt aus.');
                return;
            }
            
            if (!quantity || quantity <= 0) {
                alert('Die Menge muss größer als 0 sein.');
                return;
            }
            
            if (!logLength) {
                alert('Bitte wähle eine Scheitlänge.');
                return;
            }
            
            const product = this.products.find(p => p.id === selectInput.value);
            
            if (!product) {
                alert('Produkt nicht gefunden.');
                return;
            }
            
            // Umrechnungsfaktoren (in RM als Basis)
            const toRM = {
                'FM': 1.42,
                'RM': 1,
                'SRM': 1 / 1.42
            };
            
            // Bestellmenge in Produkteinheit umrechnen für Lagerbestandsprüfung
            const quantityInProductUnit = quantity * toRM[orderUnit] / toRM[product.unit];
            
            // Verfügbarer Bestand prüfen (Lagerbestand minus offene Reservierungen)
            const reserviert = this.reservierteMengeFuerProdukt(product.id);
            const verfuegbar = Math.max(0, (parseFloat(product.quantity) || 0) - reserviert);
            if (verfuegbar < quantityInProductUnit - 0.0001) {
                alert(`❌ Nicht genügend verfügbarer Bestand!\nLager: ${product.quantity.toFixed(2)} ${product.unit}\nDavon reserviert: ${reserviert.toFixed(2)} ${product.unit}\nVerfügbar: ${verfuegbar.toFixed(2)} ${product.unit}\nBestellt: ${quantityInProductUnit.toFixed(2)} ${product.unit} (${quantity} ${orderUnit})`);
                return;
            }
            
            // Ziel-Array bestimmen
            const targetItems = isEditing ? this.editingOrder.items : this.newOrder.items;
            
            // Prüfen ob Produkt bereits vorhanden
            const existingItem = targetItems.find(item => item.productId === product.id && item.logLength === logLength);
            
            if (existingItem) {
                // Wenn gleiche Einheit, Menge addieren
                if (existingItem.unit === orderUnit) {
                    existingItem.quantity += quantity;
                    existingItem.total = existingItem.quantity * existingItem.pricePerUnit;
                    this.calculateOrderTotals();
                    selectInput.value = '';
                    if (isEditing) {
                        this.editOrderItemQuantity = 1;
                        this.editOrderItemUnit = 'RM';
                    } else {
                        this.newOrderItemQuantity = 1;
                        this.newOrderItemUnit = 'SRM';
                    }
                    alert('✓ Menge aktualisiert: ' + existingItem.quantity.toFixed(2) + ' ' + existingItem.unit);
                    return;
                } else {
                    alert('Dieses Produkt wurde bereits mit einer anderen Einheit hinzugefügt (' + existingItem.unit + '). Bitte entferne es zuerst und füge es neu hinzu.');
                    return;
                }
            }
            
            // Preis pro Einheit basierend auf Scheitlänge und Einheit ermitteln
            let pricePerUnit = product.price; // Fallback: Einkaufspreis
            
            // Wenn priceLengths existiert und die Scheitlänge konfiguriert ist
            if (product.priceLengths && product.priceLengths[logLength]) {
                const lengthPrices = product.priceLengths[logLength];
                const srm = parseFloat(lengthPrices.srm) || 0;
                const rm = parseFloat(lengthPrices.rm) || 0;
                
                // Preis basierend auf Einheit wählen; fehlt die Einheit, aus der anderen umrechnen
                // (1 SRM = 1.42 RM, 1 FM = 1.42 RM)
                if (orderUnit === 'SRM') {
                    if (srm) pricePerUnit = srm;
                    else if (rm) pricePerUnit = rm * 1.42;
                } else if (orderUnit === 'RM') {
                    if (rm) pricePerUnit = rm;
                    else if (srm) pricePerUnit = srm / 1.42;
                } else if (orderUnit === 'FM') {
                    // FM-Preis: RM-Preis × 1.42 (da 1 FM = 1.42 RM)
                    if (rm) {
                        pricePerUnit = rm * 1.42;
                    } else if (srm) {
                        pricePerUnit = srm * 2.0164; // 1.42 × 1.42
                    }
                }
            }
            
            // Neues Item mit der eingegebenen Menge, Einheit und Scheitlänge
            // Schutz: Fallback-Preise können NaN sein (z.B. Alter Bestand ohne
            // gültigen Einkaufspreis) — dann 0 setzen statt "NaN €" anzuzeigen.
            if (!isFinite(pricePerUnit)) {
                pricePerUnit = 0;
            }
            targetItems.push({
                id: Date.now().toString() + Math.random().toString().slice(2, 7),
                productId: product.id,
                productName: product.name,
                woodType: product.woodType || '',
                logLength: logLength,
                quantity: quantity,
                unit: orderUnit,
                pricePerUnit: pricePerUnit,
                priceUnit: orderUnit,
                total: quantity * pricePerUnit
            });
            
            // Eingabefelder zurücksetzen
            selectInput.value = '';
            if (isEditing) {
                this.editOrderItemQuantity = 1;
                this.editOrderItemUnit = 'RM';
            } else {
                this.newOrderItemQuantity = 1;
                this.newOrderItemUnit = 'SRM';
            }
            
            this.calculateOrderTotals();
            console.log('Produkt mit Menge hinzugefügt:', product.name, quantity, orderUnit, logLength + 'cm');
            alert('✓ ' + product.name + ' (' + quantity.toFixed(2) + ' ' + orderUnit + ', ' + logLength + 'cm) hinzugefügt!');
        },

        removeProductFromOrder(orderItem, isEditing = false) {
            const targetItems = isEditing ? this.editingOrder.items : this.newOrder.items;
            const index = targetItems.indexOf(orderItem);
            if (index !== -1) {
                targetItems.splice(index, 1);
                this.calculateOrderTotals();
            }
        },

        updateItemQuantity(itemId, newQuantity) {
            const item = this.newOrder.items.find(item => item.productId === itemId);
            if (item) {
                if (newQuantity <= 0) {
                    this.removeProductFromOrder(item);
                } else {
                    item.quantity = newQuantity;
                    item.total = item.quantity * item.pricePerUnit;
                    this.calculateOrderTotals();
                }
            }
        },

        calculateOrderTotals() {
            // Zwischensumme berechnen (für newOrder)
            const subtotal = this.newOrder.items.reduce((sum, item) => {
                return sum + (item.quantity * item.pricePerUnit);
            }, 0);
            
            this.newOrder.subtotal = subtotal;
            this.newOrder.total = this.calculateDiscountedTotal(this.newOrder, subtotal);
            
            // Auch für editingOrder berechnen falls vorhanden
            if (this.editingOrder && this.editingOrder.items) {
                const editSubtotal = this.editingOrder.items.reduce((sum, item) => {
                    return sum + (item.quantity * item.pricePerUnit);
                }, 0);
                
                this.editingOrder.subtotal = editSubtotal;
                this.editingOrder.total = this.calculateDiscountedTotal(this.editingOrder, editSubtotal);
            }
        },

        async calculateDeliveryCostsForOrder() {
            const origin = this.storageLocations[this.newOrder.storageLocationIndex]?.address?.trim() || this.companyAddress?.trim();
            if (!this.newOrder.deliveryAddress || !origin) {
                alert('Bitte gib eine Lieferadresse und Holzlagerplatz an.');
                return;
            }
            
            this.loadingDistance = true;
            this.distanceError = '';
            
            try {
                const fromCoords = await this.geocodeAddress(origin);
                const toCoords = await this.geocodeAddress(this.newOrder.deliveryAddress);
                
                if (!fromCoords || !toCoords) {
                    throw new Error('Konnte Koordinaten nicht ermitteln');
                }
                
                const route = await this.calculateRoute(fromCoords, toCoords);
                
                const rawCost = route.distance * this.costPerKm;
                const roundedCost = Math.round(rawCost * 100) / 100; // Auf 2 Dezimalstellen runden
                
                this.newOrder.deliveryCosts = roundedCost;
                this.calculateOrderTotals();
                
                alert(`✓ Lieferkosten berechnet: €${roundedCost.toFixed(2)} (${route.distance.toFixed(1)} km)`);
            } catch (error) {
                this.distanceError = error.message;
                alert('❌ Fehler bei Berechnung: ' + error.message);
            } finally {
                this.loadingDistance = false;
            }
        },

        async addOrder() {
            try {
                // Validierung
                if (!this.newOrder.customerId) {
                    alert('Bitte wähle einen Kunden aus.');
                    return;
                }
                
                if (this.newOrder.items.length === 0) {
                    alert('Bitte füge mindestens ein Produkt hinzu.');
                    return;
                }
                
                const fulfillment = this.fulfillmentFields(this.newOrder);
                if (!this.isPickup(this.newOrder) && !fulfillment.deliveryAddress) {
                    alert('Bitte gib eine Lieferadresse an.');
                    return;
                }
                
                // Verfügbarer Bestand prüfen (Lagerbestand minus offene Reservierungen)
                for (const item of this.newOrder.items) {
                    const product = this.products.find(p => p.id === item.productId);
                    if (!product) {
                        throw new Error(`Produkt "${item.productName}" nicht gefunden`);
                    }
                    
                    const produktFaktor = this.toRMFactor(product.unit) || 1;
                    const quantityInProductUnit = (parseFloat(item.quantity) || 0) * (this.toRMFactor(item.unit) || 1) / produktFaktor;
                    const reserviert = this.reservierteMengeFuerProdukt(product.id);
                    const verfuegbar = Math.max(0, (parseFloat(product.quantity) || 0) - reserviert);
                    
                    if (verfuegbar < quantityInProductUnit - 0.0001) {
                        alert(`❌ Nicht genügend verfügbarer Bestand für "${product.name}":\nLager: ${product.quantity} ${product.unit}\nDavon reserviert: ${reserviert} ${product.unit}\nVerfügbar: ${verfuegbar.toFixed(1)} ${product.unit}\nBestellt: ${item.quantity} ${item.unit}`);
                        return;
                    }
                }
                
                this.calculateOrderTotals();
                // Bestellung erstellen
                const order = {
                    customer_id: this.newOrder.customerId,
                    customer_name: this.newOrder.customerName,
                    customer_address: this.newOrder.customerAddress,
                    fulfillmentMethod: fulfillment.fulfillmentMethod,
                    delivery_address: fulfillment.deliveryAddress,
                    items: [...this.newOrder.items],
                    subtotal: this.newOrder.subtotal,
                    delivery_costs: fulfillment.deliveryCosts,
                    storageLocationIndex: this.validStorageLocationIndex(this.newOrder.storageLocationIndex),
                    discount: Number(this.newOrder.discount) || 0,
                    discountPerSrm: this.newOrder.discountPerSrm,
                    total: this.newOrder.total,
                    payment_method: this.newOrder.paymentMethod,
                    payment_status: this.newOrder.paymentStatus,
                    delivery_date: this.newOrder.deliveryDate || null,
                    delivery_time: this.newOrder.deliveryTime || null,
                    status: this.newOrder.status,
                    notes: (this.newOrder.notes || '').trim()
                };
                
                console.log('Erstelle Bestellung:', order);
                
                // Drive Edition: Lokal speichern
                order.id = crypto.randomUUID();
                order.created_at = new Date().toISOString();
                order.updated_at = order.created_at;
                order.orderNumber = 'ORD-' + order.id.slice(0, 8).toUpperCase();
                console.log('✓ Bestellung lokal gespeichert');
                scheduleDriveSync();
                
                // WICHTIG: camelCase Felder für lokale Nutzung hinzufügen (für Vue Templates)
                order.customerId = order.customer_id;
                order.customerName = order.customer_name;
                order.customerAddress = order.customer_address;
                order.deliveryAddress = order.delivery_address;
                order.deliveryCosts = order.delivery_costs;
                order.paymentMethod = order.payment_method;
                order.paymentStatus = order.payment_status;
                order.deliveryDate = order.delivery_date;
                order.deliveryTime = order.delivery_time;
                
                console.log('Bestellung komplett:', order);
                
                // Lagerbestand reduzieren (mit Umrechnung auf Produkteinheit)
                const toRM = {
                    'FM': 1.42,
                    'RM': 1,
                    'SRM': 1 / 1.42
                };
                
                for (const item of order.items) {
                    const productIndex = this.products.findIndex(p => p.id === item.productId);
                    if (productIndex !== -1) {
                        // Bestellmenge in Produkteinheit umrechnen
                        const quantityInProductUnit = item.quantity * toRM[item.unit] / toRM[this.products[productIndex].unit];
                        // Auf 1 Nachkommastelle runden und abziehen
                        const newQuantity = Math.round((this.products[productIndex].quantity - quantityInProductUnit) * 10) / 10;
                        
                        // Array kopieren für Vue-Reaktivität
                        const updatedProducts = [...this.products];
                        updatedProducts[productIndex].quantity = newQuantity;
                        this.products = updatedProducts;
                        
                        console.log(`Bestand aktualisiert: ${item.productName}, alt: ${this.products[productIndex].quantity + quantityInProductUnit}, neu: ${newQuantity}`);
                    }
                }
                
                // Stats aktualisieren
                this.orders.push(order);
                this.ordersCount = this.orders.length;
                this.inventoryCount = this.products.length;
                this.totalValue = this.calculateTotalValue();
                
                // Zugehörige Reservierung als "umgewandelt" markieren
                if (this.pendingConvertReservationId) {
                    const res = this.reservations.find(r => r.id === this.pendingConvertReservationId);
                    if (res && res.status === 'offen') {
                        res.status = 'umgewandelt';
                        res.convertedOrderId = order.id;
                        res.updatedAt = new Date().toISOString();
                        this.saveReservations();
                    }
                    this.pendingConvertReservationId = null;
                }
                
                // Daten in localStorage speichern
                this.saveProducts();
                this.saveOrders();
                
                // Formular zurücksetzen
                this.showAddOrder = false;
                this.newOrder = emptyOrder();
                
                alert('✓ Bestellung erfolgreich erstellt!');
            } catch (error) {
                console.error('Fehler beim Speichern:', error);
                alert('❌ Fehler beim Speichern der Bestellung: ' + error.message);
            }
        },

        viewOrder(order) {
            // Bestellung in der Orders-Übersicht anzeigen (scrollen zum Order)
            this.currentView = 'orders';
            // Optional: Hier könnte man später die Order im Modal öffnen oder zur Karte scrollen
            console.log('Öffne Bestellung:', order.id);
        },

        openOrderInMaps(order) {
            // Google Maps mit Routenplanung vom Lager zur Lieferadresse öffnen
            if (!order.deliveryAddress || !order.deliveryAddress.trim()) {
                alert('Keine Lieferadresse vorhanden.');
                return;
            }
            
            // Startadresse ermitteln: Lagerplatz der Bestellung oder Firmenadresse
            let startAddress = '';
            
            // Prüfen ob Bestellung einen Lagerplatz hat
            if (order.storageLocationIndex !== undefined && order.storageLocationIndex !== null && this.storageLocations[order.storageLocationIndex]) {
                const warehouse = this.storageLocations[order.storageLocationIndex];
                startAddress = warehouse.address || warehouse.name || '';
            }
            
            // Fallback auf Firmenadresse wenn kein Lagerplatz
            if (!startAddress && this.companyAddress) {
                startAddress = this.companyAddress;
            }
            
            // URLs zusammenbauen
            const destination = encodeURIComponent(order.deliveryAddress);
            
            if (startAddress) {
                const origin = encodeURIComponent(startAddress);
                const url = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}`;
                window.open(url, '_blank');
            } else {
                // Nur Zieladresse wenn keine Startadresse verfügbar
                const url = `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
                window.open(url, '_blank');
            }
        },

        // ========== WHATSAPP BESTÄTIGUNG ==========
        
        getCustomerPhone(order) {
            // Kunden-Telefonnummer für Bestellung finden
            const customer = this.customers.find(c => c.id === order.customerId);
            return customer ? customer.phone : null;
        },

        // Ersetzt einen fest in die Vorlage geschriebenen Firmennamen (alt oder aktuell)
        // durch den Platzhalter {company_name}, damit Namensänderungen automatisch greifen.
        prepareWhatsAppTemplate(template, oldName) {
            let tpl = template || '';
            if (!tpl || tpl.includes('{company_name}')) return tpl;

            const names = [];
            if (oldName) names.push(String(oldName).trim());
            // Veralteter Name in der Standard-Formulierung ("Bestellung bei X!" … "Ihr X Team")
            const bei = tpl.match(/Bestellung bei ([^!\n]{2,60})!/);
            const team = tpl.match(/Ihr ([^\n]{2,60}?) Team\b/);
            if (bei && team && bei[1].trim() === team[1].trim()) names.push(bei[1].trim());
            names.push(String(this.companyName || '').trim());

            for (const name of names) {
                if (!name || name.length < 3 || !tpl.includes(name)) continue;
                const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                tpl = tpl.replace(new RegExp('(?<!\\p{L})' + escaped + '(?!\\p{L})', 'gu'), '{company_name}');
            }
            return tpl;
        },

        buildWhatsAppMessage(order, template) {
            // Kunden-Informationen holen
            const customer = this.customers.find(c => c.id === order.customerId);
            if (!customer) return '';

            // Bestell-Details formatieren
            const itemsText = order.items.map(item => 
                `• ${item.quantity} ${item.unit} ${item.productName} (${item.logLength}cm)`
            ).join('\n');

            const deliveryDateStr = this.formatDeliveryDate(order.deliveryDate, order.deliveryTime);
            const totalText = this.formatCurrency(order.total);
            const deliveryCostsText = this.formatCurrency(order.deliveryCosts);
            const deliveryAddress = this.isPickup(order)
                ? (this.orderAppointmentAddress(order) || 'nach Absprache')
                : (order.deliveryAddress || customer.address || '');

            // Platzhalter ersetzen
            let message = this.isPickup(order)
                ? template.replace(/Lieferdatum/g, 'Abholdatum').replace(/Lieferzeit/g, 'Abholzeit').replace(/Lieferadresse/g, 'Abholort')
                : template;
            message = message.replace(/{customer_name}/g, customer.name);
            message = message.replace(/{items}/g, itemsText);
            message = message.replace(/{total}/g, totalText);
            message = message.replace(/{delivery_costs}/g, deliveryCostsText);
            message = message.replace(/{delivery_date}/g, deliveryDateStr);
            message = message.replace(/{delivery_time}/g, order.deliveryTime || '');
            message = message.replace(/{delivery_address}/g, deliveryAddress);
            // Firmennamen einsetzen (aus Einstellungen oder Fallback)
            const companyName = this.companyName || 'FireWoodFlow';
            // Alt-Vorlagen enthielten "FireWoodFlow" fest verdrahtet
            message = message.replace(/FireWoodFlow/g, companyName);
            message = message.replace(/{company_name}/g, companyName);

            return message;
        },

        sendWhatsAppConfirmation(order) {
            // Kunden-Informationen holen
            const customer = this.customers.find(c => c.id === order.customerId);
            if (!customer || !customer.phone) {
                alert('Keine Telefonnummer für diesen Kunden gespeichert.');
                return;
            }

            // Nachricht mit Template bauen
            const message = this.buildWhatsAppMessage(order, this.whatsappConfirmationTemplate);

            // URL encoden für WhatsApp
            const encodedMessage = encodeURIComponent(message);
            
            // WhatsApp Link erstellen (wa.me Format)
            // Entferne + und Leerzeichen von der Telefonnummer
            const cleanPhone = customer.phone.replace(/[\s\+\-]/g, '');
            const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodedMessage}`;

            // In neuem Tab öffnen
            window.open(whatsappUrl, '_blank');
            
            console.log('WhatsApp Bestätigung geöffnet für:', customer.name, '-', customer.phone);
        },

        testWhatsAppTemplate() {
            // Test-Bestellung für Vorschau erstellen
            const testOrder = {
                customerId: 'test',
                customerName: 'Max Mustermann',
                deliveryDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                deliveryTime: '14:00',
                deliveryAddress: 'Musterstraße 123, 12345 Musterstadt',
                deliveryCosts: 35.50,
                total: 485.00,
                items: [
                    { quantity: 5, unit: 'RM', productName: 'Eiche', logLength: 50 },
                    { quantity: 2, unit: 'RM', productName: 'Buche', logLength: 33 }
                ]
            };

            // Mock customer for test
            this.customers = [{ id: 'test', name: 'Max Mustermann', phone: '+49123456789' }];

            // Nachricht mit Template bauen
            const message = this.buildWhatsAppMessage(testOrder, this.whatsappConfirmationTemplate);

            // URL encoden für WhatsApp
            const encodedMessage = encodeURIComponent(message);
            const whatsappUrl = `https://wa.me/49123456789?text=${encodedMessage}`;

            // In neuem Tab öffnen
            window.open(whatsappUrl, '_blank');

            console.log('WhatsApp Template Test geöffnet');
        },

        resetWhatsAppTemplate() {
            if (!confirm('WhatsApp Bestätigungstext auf die Standardvorlage zurücksetzen?')) return;
            this.whatsappConfirmationTemplate = `Hallo {customer_name},\n\nvielen Dank für Ihre Bestellung bei {company_name}!\n\n📦 **Bestellübersicht**:\n{items}\n\n💰 **Gesamtsumme**: {total} (inkl. {delivery_costs} Lieferkosten)\n\n📅 **Lieferdatum**: {delivery_date}\n📍 **Lieferadresse**: {delivery_address}\n\nBei Fragen antworten Sie einfach auf diese Nachricht.\n\nMit freundlichen Grüßen,\nIhr {company_name} Team`;
            this.saveCompanySettings();
        },

        editOrder(order) {
            // Items normalisieren: alte Bestellungen können ohne
            // pricePerUnit/woodType gespeichert sein — ohne Aufbereitung
            // zeigt der Editor "NaN €" und leere Texte.
            const customer = this.customers.find(c => c.id === order.customerId);
            this.editingOrder = {
                ...order,
                fulfillmentMethod: this.isPickup(order) ? 'pickup' : 'delivery',
                ...(this.isPickup(order) ? {
                    deliveryAddress: customer?.address || order.customerAddress || '',
                    deliveryCosts: Number(customer?.deliveryCosts) || 0
                } : {}),
                discount: Number(order.discount) || 0,
                items: (order.items || []).map(item => ({
                    ...item,
                    pricePerUnit: isFinite(parseFloat(item.pricePerUnit))
                        ? parseFloat(item.pricePerUnit)
                        : (parseFloat(item.price) || 0),
                    quantity: parseFloat(item.quantity) || 0,
                    logLength: item.logLength ?? item.log_length ?? null,
                    woodType: item.woodType ?? item.wood_type ?? ''
                }))
            };
            this.showEditOrder = true;
        },

        async saveOrder() {
            try {
                // Validierung
                if (!this.editingOrder.customerId) {
                    alert('Bitte wähle einen Kunden aus.');
                    return;
                }
                
                if (this.editingOrder.items.length === 0) {
                    alert('Bitte füge mindestens ein Produkt hinzu.');
                    return;
                }
                
                const fulfillment = this.fulfillmentFields(this.editingOrder);
                if (!this.isPickup(this.editingOrder) && !fulfillment.deliveryAddress) {
                    alert('Bitte gib eine Lieferadresse an.');
                    return;
                }
                this.calculateOrderTotals();
                // Index finden
                const index = this.orders.findIndex(o => o.id === this.editingOrder.id);
                
                if (index !== -1) {
                    // Bestand anpassen (Differenz berechnen)
                    const oldOrder = this.orders[index];
                    
                    // Alten Bestand wiederherstellen (mit Umrechnung auf Produkteinheit)
                    const toRM = {
                        'FM': 1.42,
                        'RM': 1,
                        'SRM': 1 / 1.42
                    };
                    
                    for (const item of oldOrder.items) {
                        const productIndex = this.products.findIndex(p => p.id === item.productId);
                        if (productIndex !== -1) {
                            const quantityInProductUnit = item.quantity * toRM[item.unit] / toRM[this.products[productIndex].unit];
                            this.products[productIndex].quantity = Math.round((this.products[productIndex].quantity + quantityInProductUnit) * 10) / 10;
                        }
                    }
                    
                    // Neuen Bestand abziehen (mit Umrechnung auf Produkteinheit)
                    for (const item of this.editingOrder.items) {
                        const productIndex = this.products.findIndex(p => p.id === item.productId);
                        if (productIndex !== -1) {
                            const quantityInProductUnit = item.quantity * toRM[item.unit] / toRM[this.products[productIndex].unit];
                            const reserviert = this.reservierteMengeFuerProdukt(this.products[productIndex].id);
                            const verfuegbar = Math.max(0, this.products[productIndex].quantity - reserviert);
                            if (verfuegbar < quantityInProductUnit - 0.0001) {
                                alert(`❌ Nicht genügend verfügbarer Bestand für "${this.products[productIndex].name}":\nLager: ${this.products[productIndex].quantity} ${this.products[productIndex].unit}\nDavon reserviert: ${reserviert} ${this.products[productIndex].unit}\nVerfügbar: ${verfuegbar.toFixed(1)} ${this.products[productIndex].unit}`);
                                return;
                            }
                            this.products[productIndex].quantity = Math.round((this.products[productIndex].quantity - quantityInProductUnit) * 10) / 10;
                        }
                    }
                    
                    // Bestellung aktualisieren
                    const updatedOrderData = {
                        customer_id: this.editingOrder.customerId,
                        customer_name: this.editingOrder.customerName,
                        customer_address: this.editingOrder.customerAddress,
                        fulfillmentMethod: fulfillment.fulfillmentMethod,
                        delivery_address: fulfillment.deliveryAddress,
                        items: [...this.editingOrder.items],
                        subtotal: this.editingOrder.subtotal,
                        delivery_costs: fulfillment.deliveryCosts,
                        discount: Number(this.editingOrder.discount) || 0,
                        discountPerSrm: Number(this.editingOrder.discountPerSrm) || 0,
                        total: this.editingOrder.total,
                        payment_method: this.editingOrder.paymentMethod,
                        payment_status: this.editingOrder.paymentStatus,
                        delivery_date: this.editingOrder.deliveryDate || null,
                        delivery_time: this.editingOrder.deliveryTime || null,
                        status: this.editingOrder.status,
                        notes: (this.editingOrder.notes || '').trim()
                    };
                    
                    // Drive Edition: lokal aktualisieren
                    scheduleDriveSync();
                    
                    // Lokal aktualisieren
                    const updatedOrder = {
                        ...this.orders[index],
                        ...updatedOrderData,
                        updatedAt: new Date().toISOString()
                    };
                    
                    // WICHTIG: camelCase Felder für lokale Nutzung hinzufügen (für Vue Templates)
                    updatedOrder.customerId = updatedOrder.customer_id;
                    updatedOrder.customerName = updatedOrder.customer_name;
                    updatedOrder.customerAddress = updatedOrder.customer_address;
                    updatedOrder.deliveryAddress = updatedOrder.delivery_address;
                    updatedOrder.deliveryCosts = updatedOrder.delivery_costs;
                    updatedOrder.paymentMethod = updatedOrder.payment_method;
                    updatedOrder.paymentStatus = updatedOrder.payment_status;
                    updatedOrder.deliveryDate = updatedOrder.delivery_date;
                    updatedOrder.deliveryTime = updatedOrder.delivery_time;
                    
                    // Statusänderung für Activity-Feed protokollieren (wenn sich Status geändert hat)
                    const previousOrder = this.orders[index];
                    if (previousOrder.status !== updatedOrder.status) {
                        updatedOrder.statusUpdatedAt = new Date().toISOString();
                    } else if (previousOrder.statusUpdatedAt) {
                        // Bestehenden Wert behalten
                        updatedOrder.statusUpdatedAt = previousOrder.statusUpdatedAt;
                    }
                    
                    const updatedOrders = [...this.orders];
                    updatedOrders[index] = updatedOrder;
                    this.orders = updatedOrders;
                    
                    // Stats aktualisieren
                    this.inventoryCount = this.products.length;
                    this.totalValue = this.calculateTotalValue();
                    
                    // In localStorage speichern
                    this.saveProducts();
                    this.saveOrders();
                    
                    setTimeout(() => {
                        this.showEditOrder = false;
                        this.editingOrder = null;
                    }, 100);
                    
                    alert('✓ Bestellung erfolgreich aktualisiert!');
                } else {
                    throw new Error('Bestellung nicht gefunden');
                }
            } catch (error) {
                console.error('Fehler beim Speichern:', error);
                alert('❌ Fehler beim Speichern: ' + error.message);
            }
        },

        async deleteOrder(order) {
            if (confirm('Möchtest du die Bestellung "' + order.orderNumber + '" wirklich löschen?')) {
                // Drive Edition: lokal, Bestand wird direkt hier wiederhergestellt
                
                // Bestand wiederherstellen (mit Umrechnung auf Produkteinheit)
                const toRM = {
                    'FM': 1.42,
                    'RM': 1,
                    'SRM': 1 / 1.42
                };
                
                for (const item of order.items) {
                    const productIndex = this.products.findIndex(p => p.id === item.productId);
                    if (productIndex !== -1) {
                        const quantityInProductUnit = item.quantity * toRM[item.unit] / toRM[this.products[productIndex].unit];
                        this.products[productIndex].quantity = Math.round((this.products[productIndex].quantity + quantityInProductUnit) * 10) / 10;
                    }
                }
                
                this.orders = this.orders.filter(o => o.id !== order.id);
                this.ordersCount = this.orders.length;
                this.inventoryCount = this.products.length;
                this.totalValue = this.calculateTotalValue();
                
                // In localStorage speichern
                this.saveProducts();
                this.saveOrders();
                
                alert('✓ Bestellung gelöscht.');
            }
        },
        
        saveOrders() {
            localStorage.setItem('firewoodflow_orders', JSON.stringify(this.orders));
            scheduleDriveSync();
        },

        // ========== RESERVIERUNGEN (Menge blockieren, Bestellung erfolgt später) ==========

        normalizeReservation(r) {
            const rawItems = Array.isArray(r.items) ? r.items : [];
            const items = rawItems.map((item, index) => ({
                id: item.id || `${r.id || 'res'}-item-${index + 1}`,
                productId: item.productId || item.product_id || '',
                productName: item.productName || item.product_name || '',
                woodType: item.woodType || item.wood_type || '',
                logLength: item.logLength ?? item.log_length ?? null,
                productUnit: item.productUnit || item.product_unit || 'RM',
                quantity: parseFloat(item.quantity) || 0,
                unit: item.unit || 'RM'
            }));
            if (items.length === 0 && (r.productId || r.product_id)) {
                items.push({
                    id: `${r.id || 'res'}-item-1`,
                    productId: r.productId || r.product_id,
                    productName: r.productName || r.product_name || '',
                    woodType: r.woodType || r.wood_type || '',
                    logLength: r.logLength ?? r.log_length ?? null,
                    productUnit: r.productUnit || r.product_unit || 'RM',
                    quantity: parseFloat(r.quantity) || 0,
                    unit: r.unit || 'RM'
                });
            }
            return {
                id: r.id || crypto.randomUUID(),
                customerId: r.customerId || r.customer_id || '',
                customerName: r.customerName || r.customer_name || '',
                items,
                note: r.note || '',
                reminderAt: r.reminderAt || r.reminder_at || null,
                reminderDismissed: !!(r.reminderDismissed ?? r.reminder_dismissed),
                reminderDismissedAt: r.reminderDismissedAt || r.reminder_dismissed_at || null,
                status: r.status || 'offen',
                convertedOrderId: r.convertedOrderId || r.converted_order_id || null,
                createdAt: r.createdAt || r.created_at || new Date().toISOString(),
                updatedAt: r.updatedAt || r.updated_at || new Date().toISOString()
            };
        },

        saveReservations() {
            localStorage.setItem('firewoodflow_reservations', JSON.stringify(this.reservations));
            scheduleDriveSync();
        },

        // ===== Warteliste =====
        normalizeWaitlistEntry(w) {
            return {
                id: w.id || crypto.randomUUID(),
                customerId: w.customerId || '',
                customerName: w.customerName || '',
                phone: w.phone || '',
                productId: w.productId || '',
                productName: w.productName || '',
                quantity: parseFloat(w.quantity) || 0,
                unit: w.unit || 'RM',
                note: w.note || '',
                status: w.status || 'offen',
                createdAt: w.createdAt || new Date().toISOString(),
                contactedAt: w.contactedAt || null,
                doneAt: w.doneAt || null,
                updatedAt: w.updatedAt || new Date().toISOString()
            };
        },

        saveWaitlist() {
            localStorage.setItem('firewoodflow_waitlist', JSON.stringify(this.waitlist));
            scheduleDriveSync();
        },

        resetWaitlistForm() {
            this.editingWaitlistId = null;
            this.newWaitlist = {
                customerId: '',
                customerName: '',
                phone: '',
                productId: '',
                productName: '',
                quantity: 1,
                unit: 'RM',
                note: ''
            };
        },

        openAddWaitlist() {
            this.resetWaitlistForm();
            this.showAddWaitlist = true;
        },

        openEditWaitlist(entry) {
            const source = this.waitlist.find(w => w.id === entry?.id);
            if (!source) return;
            this.resetWaitlistForm();
            this.editingWaitlistId = source.id;
            this.newWaitlist = {
                customerId: source.customerId || '',
                customerName: source.customerName || '',
                phone: source.phone || '',
                productId: source.productId || '',
                productName: source.productName || '',
                quantity: source.quantity || 1,
                unit: source.unit || 'RM',
                note: source.note || ''
            };
            this.showAddWaitlist = true;
        },

        closeWaitlistModal() {
            this.showAddWaitlist = false;
            this.resetWaitlistForm();
        },

        onWaitlistCustomerChange() {
            const customer = this.customers.find(c => c.id === this.newWaitlist.customerId);
            if (customer) {
                this.newWaitlist.customerName = customer.name || '';
                this.newWaitlist.phone = customer.phone || '';
            }
        },

        onWaitlistProductChange() {
            const product = this.products.find(p => p.id === this.newWaitlist.productId);
            if (product) {
                this.newWaitlist.productName = product.name || '';
                this.newWaitlist.unit = product.unit || 'RM';
            }
        },

        saveWaitlistEntry() {
            const name = (this.newWaitlist.customerName || '').trim();
            const productName = (this.newWaitlist.productName || '').trim();
            if (!name || !productName) {
                alert('Bitte Kunde und gewünschtes Produkt angeben.');
                return;
            }
            const now = new Date().toISOString();
            const base = {
                customerId: this.newWaitlist.customerId || '',
                customerName: name,
                phone: (this.newWaitlist.phone || '').trim(),
                productId: this.newWaitlist.productId || '',
                productName,
                quantity: parseFloat(this.newWaitlist.quantity) || 0,
                unit: this.newWaitlist.unit || 'RM',
                note: (this.newWaitlist.note || '').trim(),
                updatedAt: now
            };
            if (this.editingWaitlistId) {
                const index = this.waitlist.findIndex(w => w.id === this.editingWaitlistId);
                if (index !== -1) {
                    const next = [...this.waitlist];
                    next[index] = { ...next[index], ...base };
                    this.waitlist = next;
                }
            } else {
                this.waitlist = [...this.waitlist, {
                    ...base,
                    id: crypto.randomUUID(),
                    status: 'offen',
                    createdAt: now,
                    contactedAt: null,
                    doneAt: null
                }];
            }
            this.saveWaitlist();
            this.closeWaitlistModal();
        },

        markWaitlistContacted(entry) {
            if (!entry || entry.status === 'erledigt') return;
            const now = new Date().toISOString();
            this.waitlist = this.waitlist.map(w => w.id === entry.id
                ? { ...w, status: 'kontaktiert', contactedAt: w.contactedAt || now, updatedAt: now }
                : w);
            this.saveWaitlist();
        },

        markWaitlistDone(entry) {
            if (!entry) return;
            const now = new Date().toISOString();
            this.waitlist = this.waitlist.map(w => w.id === entry.id
                ? { ...w, status: 'erledigt', doneAt: now, updatedAt: now }
                : w);
            this.saveWaitlist();
        },

        reopenWaitlist(entry) {
            if (!entry) return;
            const now = new Date().toISOString();
            this.waitlist = this.waitlist.map(w => w.id === entry.id
                ? { ...w, status: 'offen', doneAt: null, updatedAt: now }
                : w);
            this.saveWaitlist();
        },

        removeWaitlistEntry(entry) {
            if (!entry) return;
            if (!confirm('Eintrag von "' + (entry.customerName || 'Unbekannt') + '" wirklich löschen?')) return;
            this.waitlist = this.waitlist.filter(w => w.id !== entry.id);
            this.saveWaitlist();
        },

        waitlistStatusLabel(status) {
            if (status === 'kontaktiert') return 'Kontaktiert';
            if (status === 'erledigt') return 'Erledigt';
            return 'Offen';
        },

        phoneForDial(phone) {
            let p = String(phone || '').replace(/[^0-9+]/g, '');
            if (!p) return '';
            if (!p.startsWith('+')) {
                if (p.startsWith('0')) p = '+49' + p.substring(1);
                else if (p.startsWith('49')) p = '+' + p;
                else p = '+49' + p;
            }
            return p;
        },

        waitlistWhatsAppMessage(entry) {
            if (!entry) return '';
            const menge = entry.quantity ? `${entry.quantity} ${entry.unit}` : '';
            const product = [entry.productName, menge].filter(Boolean).join(' · ');
            return `Hallo ${entry.customerName || ''},\n\nSie stehen bei uns auf der Warteliste für ${product}. Wir haben wieder Ware da – passt es Ihnen, wenn wir liefern bzw. Sie sie abholen?\n\nMelden Sie sich einfach kurz.\n\nViele Grüße\n${this.companyName || ''}`.trim();
        },

        waitlistWhatsAppLink(entry) {
            // wa.me erwartet die Nummer ohne führendes Plus
            const phone = this.phoneForDial(entry?.phone).replace('+', '');
            if (!phone) return '#';
            return `https://wa.me/${phone}?text=${encodeURIComponent(this.waitlistWhatsAppMessage(entry))}`;
        },

        // ===== Rundruf (WhatsApp-Werbung mit Einwilligung) =====
        // Nachrichtentext für einen einzelnen Kunden (Platzhalter ersetzen)
        buildBroadcastMessage(customer) {
            const companyName = this.companyName || 'FireWoodFlow';
            return String(this.broadcastMessage || '')
                .replace(/\{customer_name\}/g, (customer && customer.name) || '')
                .replace(/\{company_name\}/g, companyName);
        },

        // Text der Einwilligungs-Anfrage für einen einzelnen Kunden
        buildBroadcastConsentMessage(customer) {
            const companyName = this.companyName || 'FireWoodFlow';
            const tpl = this.broadcastConsentTemplate || DEFAULT_BROADCAST_CONSENT_TEMPLATE;
            return String(tpl)
                .replace(/\{customer_name\}/g, (customer && customer.name) || '')
                .replace(/\{company_name\}/g, companyName);
        },

        broadcastWhatsAppLink(customer) {
            const phone = this.phoneForDial(customer?.phone).replace('+', '');
            if (!phone) return '#';
            return `https://wa.me/${phone}?text=${encodeURIComponent(this.buildBroadcastMessage(customer))}`;
        },

        broadcastConsentWhatsAppLink(customer) {
            const phone = this.phoneForDial(customer?.phone).replace('+', '');
            if (!phone) return '#';
            return `https://wa.me/${phone}?text=${encodeURIComponent(this.buildBroadcastConsentMessage(customer))}`;
        },

        // Einwilligungs-Anfrage gesendet: Zeitpunkt + Wortlaut als Nachweis sichern
        markBroadcastConsentRequested(customer) {
            if (!customer) return;
            const now = new Date().toISOString();
            const text = this.buildBroadcastConsentMessage(customer);
            this.customers = this.customers.map(c => c.id === customer.id
                ? { ...c, broadcastConsentRequestedAt: now, broadcastConsentRequestText: text, updatedAt: now }
                : c);
            this.saveCustomers();
        },

        markBroadcastSent(customer) {
            if (!customer) return;
            const now = new Date().toISOString();
            this.customers = this.customers.map(c => c.id === customer.id
                ? { ...c, broadcastLastSentAt: now, updatedAt: now }
                : c);
            this.saveCustomers();
        },

        toggleBroadcastSelection(id) {
            this.broadcastSelectedIds = this.broadcastSelectedIds.includes(id)
                ? this.broadcastSelectedIds.filter(x => x !== id)
                : [...this.broadcastSelectedIds, id];
        },

        selectAllBroadcastRecipients() {
            this.broadcastSelectedIds = this.broadcastRecipients.map(c => c.id);
        },

        clearBroadcastSelection() {
            this.broadcastSelectedIds = [];
        },

        insertBroadcastTemplate() {
            if ((this.broadcastMessage || '').trim() && !confirm('Vorlage einsetzen? Der aktuelle Nachrichtentext wird ersetzt.')) return;
            this.broadcastMessage = DEFAULT_BROADCAST_MESSAGE_TEMPLATE;
            this.saveBroadcastDraft();
        },

        appendBroadcastOptOut() {
            if (this.broadcastHasOptOut) return;
            const baseText = (this.broadcastMessage || '').trimEnd();
            this.broadcastMessage = (baseText ? baseText + '\n\n' : '') + BROADCAST_OPT_OUT_LINE;
            this.saveBroadcastDraft();
        },

        saveBroadcastDraft() {
            this.saveCompanySettings();
        },

        resetBroadcastConsentTemplate() {
            if (!confirm('Einwilligungs-Nachricht auf den Standardtext zurücksetzen?')) return;
            this.broadcastConsentTemplate = DEFAULT_BROADCAST_CONSENT_TEMPLATE;
            this.saveCompanySettings();
        },

        onBroadcastConsentToggle() {
            if (!this.editingCustomer) return;
            if (this.editingCustomer.broadcastConsent) {
                if (!this.editingCustomer.broadcastConsentAt) {
                    this.editingCustomer.broadcastConsentAt = new Date().toISOString().split('T')[0];
                }
                if (!this.editingCustomer.broadcastConsentMethod) {
                    this.editingCustomer.broadcastConsentMethod = 'whatsapp';
                }
            }
        },

        startBroadcast() {
            if (this.broadcastRunning) return;
            if (!this.broadcastMessageText) {
                alert('Bitte zuerst die Rundruf-Nachricht schreiben.');
                return;
            }
            const recipients = this.broadcastRecipients.filter(c => this.broadcastSelectedIds.includes(c.id));
            if (recipients.length === 0) {
                alert('Bitte mindestens einen Kunden mit Einwilligung auswählen.');
                return;
            }
            if (!this.broadcastHasOptOut &&
                !confirm('Der Nachricht fehlt ein Abmelde-Hinweis (z. B. „Zum Abbestellen … STOP“). Für Werbe-Nachrichten ist er vorgeschrieben. Trotzdem starten?')) {
                return;
            }
            this.saveBroadcastDraft();
            this.broadcastQueue = recipients.map(c => c.id);
            this.broadcastQueueIndex = 0;
        },

        openBroadcastWhatsApp() {
            const customer = this.broadcastCurrentRecipient;
            if (!customer) return;
            window.open(this.broadcastWhatsAppLink(customer), '_blank');
            this.markBroadcastSent(customer);
            this.broadcastQueueIndex = this.broadcastQueueIndex + 1;
        },

        skipBroadcastRecipient() {
            if (!this.broadcastRunning) return;
            this.broadcastQueueIndex = this.broadcastQueueIndex + 1;
        },

        cancelBroadcast() {
            if (this.broadcastRunning && !confirm('Rundruf abbrechen? Bereits geöffnete Chats bleiben bestehen.')) return;
            this.broadcastQueue = [];
            this.broadcastQueueIndex = 0;
        },

        closeBroadcastSummary() {
            this.broadcastQueue = [];
            this.broadcastQueueIndex = 0;
        },

        // Positionsliste einer Reservierung (inkl. Fallback für alte Einzel-Felder)
        reservationItems(reservation) {
            if (Array.isArray(reservation?.items) && reservation.items.length > 0) return reservation.items;
            if (reservation?.productId) {
                return [{
                    id: `${reservation.id || 'res'}-item-1`,
                    productId: reservation.productId,
                    productName: reservation.productName || '',
                    woodType: reservation.woodType || '',
                    logLength: reservation.logLength ?? null,
                    productUnit: reservation.productUnit || 'RM',
                    quantity: parseFloat(reservation.quantity) || 0,
                    unit: reservation.unit || 'RM'
                }];
            }
            return [];
        },

        reservationItemsText(reservation) {
            return this.reservationItems(reservation).map(item => {
                const length = item.logLength ? ` (${item.logLength} cm)` : '';
                return `${item.quantity} ${item.unit} · ${item.productName}${length}`;
            }).join(', ');
        },

        reservationTitle(reservation) {
            const items = this.reservationItems(reservation);
            if (items.length === 0) return 'Reservierung';
            const first = items[0].productName || 'Reservierung';
            return items.length > 1 ? `${first} +${items.length - 1} weitere` : first;
        },

        reservationProductItem(reservation, productId) {
            return this.reservationItems(reservation).find(item => item.productId === productId) || null;
        },

        reservationItemLabel(item) {
            if (!item) return '';
            return `${item.quantity} ${item.unit}${item.logLength ? ' · ' + item.logLength + ' cm' : ''}`;
        },

        // Menge eines Produkts in den aktuellen Formularpositionen (in Produkteinheit)
        reservationDraftQuantityForProduct(productId) {
            const product = this.products.find(p => p.id === productId);
            if (!product) return 0;
            const produktFaktor = this.toRMFactor(product.unit) || 1;
            return this.reservationItems({ items: this.newReservation.items })
                .filter(item => item.productId === productId)
                .reduce((sum, item) => sum + (this.mengeInRM(item.quantity, item.unit) / produktFaktor), 0);
        },

        // Reservierte Menge eines Produkts (nur offene) in Produkteinheit
        reservierteMengeFuerProdukt(productId, excludeReservationId = null) {
            const product = this.products.find(p => p.id === productId);
            if (!product) return 0;
            const produktFaktor = this.toRMFactor(product.unit) || 1;
            return Math.round(this.reservations
                .filter(r => r.status === 'offen' && r.id !== excludeReservationId)
                .reduce((sum, r) => sum + this.reservationItems(r)
                    .filter(item => item.productId === productId)
                    .reduce((itemSum, item) => itemSum + (this.mengeInRM(item.quantity, item.unit) / produktFaktor), 0), 0) * 100) / 100;
        },

        // Verfügbar = Lagerbestand minus offene Reservierungen (in Produkteinheit)
        verfuegbareMenge(product, excludeReservationId = null) {
            return Math.max(0, Math.round(((parseFloat(product.quantity) || 0) - this.reservierteMengeFuerProdukt(product.id, excludeReservationId)) * 100) / 100);
        },

        // Anhang für Produkt-Selects: ", verfügbar: 8,5 RM" (nur wenn reserviert)
        verfuegbarLabel(product) {
            const reserviert = this.reservierteMengeFuerProdukt(product.id);
            if (reserviert <= 0) return '';
            return ', verfügbar: ' + this.verfuegbareMenge(product).toFixed(1) + ' ' + product.unit;
        },

        resetReservationForm() {
            this.editingReservationId = null;
            this.newReservation = {
                productId: '',
                customerId: '',
                customerName: '',
                quantity: 1,
                unit: 'RM',
                logLength: '',
                items: [],
                note: '',
                reminderAt: ''
            };
        },

        closeReservationModal() {
            this.showAddReservation = false;
            this.resetReservationForm();
        },

        reservationCustomer(reservation) {
            if (!reservation?.customerId) return null;
            return this.customers.find(c => c.id === reservation.customerId) || null;
        },

        openReservationsForCustomer(customer) {
            if (!customer) return 0;
            return this.reservations.filter(r => r.customerId === customer.id && r.status === 'offen').length;
        },

        reservationStatusLabel(status) {
            if (status === 'umgewandelt') return '→ Bestellung';
            if (status === 'storniert') return 'Freigegeben';
            return 'Offen';
        },

        formatReminderDateTime(value) {
            if (!value) return '';
            const date = new Date(value);
            if (Number.isNaN(date.getTime())) return '';
            return date.toLocaleString('de-DE', {
                day: '2-digit', month: '2-digit', year: 'numeric',
                hour: '2-digit', minute: '2-digit'
            }) + ' Uhr';
        },

        toDatetimeLocalValue(value) {
            const date = new Date(value);
            if (Number.isNaN(date.getTime())) return '';
            const pad = n => String(n).padStart(2, '0');
            return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
        },

        parseReminderInput(value) {
            if (!value) return null;
            const date = new Date(value);
            if (Number.isNaN(date.getTime())) {
                alert('Bitte gib einen gültigen Erinnerungszeitpunkt ein.');
                return undefined;
            }
            if (date.getTime() <= Date.now()) {
                alert('Der Erinnerungszeitpunkt muss in der Zukunft liegen.');
                return undefined;
            }
            return date.toISOString();
        },

        onReservationCustomerChange() {
            const customer = this.newReservation.customerId
                ? this.customers.find(c => c.id === this.newReservation.customerId)
                : null;
            const product = this.products.find(p => p.id === this.newReservation.productId);
            if (customer) {
                this.newReservation.logLength = this.customerOrderLogLength(customer);
            } else if (product) {
                this.newReservation.logLength = product.logLength || '';
            }
        },

        openReservationModal() {
            this.resetReservationForm();
            this.showAddReservation = true;
        },

        openAddReservation(product) {
            this.resetReservationForm();
            if (product) {
                this.newReservation.productId = product.id;
                this.newReservation.unit = product.unit || 'RM';
                this.newReservation.logLength = product.logLength || '';
            }
            this.showAddReservation = true;
        },

        openEditReservation(reservation) {
            const source = this.reservations.find(r => r.id === reservation?.id);
            if (!source) return;
            if (source.status !== 'offen') {
                alert('Nur offene Reservierungen können bearbeitet werden.');
                return;
            }
            this.resetReservationForm();
            const linkedCustomer = source.customerId
                ? this.customers.find(c => c.id === source.customerId)
                : null;
            this.editingReservationId = source.id;
            this.newReservation = {
                productId: '',
                customerId: linkedCustomer ? linkedCustomer.id : '',
                customerName: linkedCustomer ? (linkedCustomer.name || source.customerName || '') : (source.customerName || ''),
                quantity: 1,
                unit: 'RM',
                logLength: linkedCustomer ? this.customerOrderLogLength(linkedCustomer) : '',
                items: this.reservationItems(source).map(item => ({ ...item })),
                note: source.note || '',
                reminderAt: this.toDatetimeLocalValue(source.reminderAt)
            };
            this.showAddReservation = true;
        },

        onReservationProductChange() {
            const product = this.products.find(p => p.id === this.newReservation.productId);
            if (product) {
                this.newReservation.unit = product.unit || 'RM';
                const customer = this.newReservation.customerId
                    ? this.customers.find(c => c.id === this.newReservation.customerId)
                    : null;
                this.newReservation.logLength = customer
                    ? this.customerOrderLogLength(customer)
                    : (product.logLength || '');
            }
        },

        addProductToReservation() {
            const product = this.products.find(p => p.id === this.newReservation.productId);
            if (!product) {
                alert('Bitte wähle ein Produkt aus.');
                return;
            }
            const quantity = parseFloat(this.newReservation.quantity);
            if (!quantity || quantity <= 0) {
                alert('Bitte gib eine Menge größer als 0 ein.');
                return;
            }
            const unit = this.newReservation.unit || product.unit || 'RM';
            const logLength = this.newReservation.logLength || product.logLength || null;
            const quantityInProductUnit = this.mengeInRM(quantity, unit) / (this.toRMFactor(product.unit) || 1);
            const verfuegbar = this.verfuegbareMenge(product, this.editingReservationId);
            const bereitsImFormular = this.reservationDraftQuantityForProduct(product.id);
            if (bereitsImFormular + quantityInProductUnit > verfuegbar + 0.0001) {
                alert(`❌ Nicht genügend verfügbarer Bestand für "${product.name}":\nLager: ${product.quantity} ${product.unit}\nDavon reserviert: ${this.reservierteMengeFuerProdukt(product.id, this.editingReservationId)} ${product.unit}\nVerfügbar: ${verfuegbar} ${product.unit}\nBereits im Formular: ${bereitsImFormular.toFixed(2)} ${product.unit}`);
                return;
            }

            const existingItem = this.newReservation.items.find(item =>
                item.productId === product.id && String(item.logLength ?? '') === String(logLength ?? '') && item.unit === unit);
            if (existingItem) {
                existingItem.quantity += quantity;
            } else {
                this.newReservation.items.push({
                    id: crypto.randomUUID(),
                    productId: product.id,
                    productName: product.name,
                    woodType: product.woodType || product.wood_type || '',
                    logLength: logLength,
                    productUnit: product.unit || 'RM',
                    quantity: quantity,
                    unit: unit
                });
            }

            this.newReservation.productId = '';
            this.newReservation.quantity = 1;
            this.newReservation.unit = 'RM';
            const customer = this.newReservation.customerId
                ? this.customers.find(c => c.id === this.newReservation.customerId)
                : null;
            this.newReservation.logLength = customer ? this.customerOrderLogLength(customer) : '';
        },

        removeProductFromReservation(item) {
            const index = this.newReservation.items.indexOf(item);
            if (index !== -1) this.newReservation.items.splice(index, 1);
        },

        openReservationReminderModal(reservation) {
            if (!reservation || reservation.status !== 'offen') return;
            this.reminderReservationId = reservation.id;
            this.reminderInput = this.toDatetimeLocalValue(reservation.reminderAt);
            this.showReservationReminderModal = true;
        },

        saveReservationReminder() {
            const reservation = this.reminderReservation;
            if (!reservation) return;
            const reminderAt = this.parseReminderInput(this.reminderInput);
            if (reminderAt === undefined) return;
            if (!reminderAt) {
                alert('Bitte wähle einen Erinnerungszeitpunkt aus.');
                return;
            }
            reservation.reminderAt = reminderAt;
            reservation.reminderDismissed = false;
            reservation.reminderDismissedAt = null;
            reservation.updatedAt = new Date().toISOString();
            this.saveReservations();
            this.currentTime = Date.now();
            this.showReservationReminderModal = false;
            this.reminderReservationId = null;
            this.reminderInput = '';
            alert('✓ Erinnerung gespeichert.');
        },

        removeReservationReminder() {
            const reservation = this.reminderReservation;
            if (!reservation) return;
            reservation.reminderAt = null;
            reservation.reminderDismissed = false;
            reservation.reminderDismissedAt = null;
            reservation.updatedAt = new Date().toISOString();
            this.saveReservations();
            this.showReservationReminderModal = false;
            this.reminderReservationId = null;
            this.reminderInput = '';
            alert('✓ Erinnerung entfernt.');
        },

        dismissReservationReminder(reservation) {
            const target = this.reservations.find(r => r.id === reservation.id);
            if (!target) return;
            target.reminderDismissed = true;
            target.reminderDismissedAt = new Date().toISOString();
            target.updatedAt = new Date().toISOString();
            this.saveReservations();
        },

        async submitReservation() {
            if (!Array.isArray(this.newReservation.items) || this.newReservation.items.length === 0) {
                alert('Bitte füge mindestens ein Produkt hinzu.');
                return;
            }

            const items = [];
            const requestedByProduct = new Map();
            for (const rawItem of this.newReservation.items) {
                const product = this.products.find(p => p.id === rawItem.productId);
                if (!product) {
                    alert('Ein reserviertes Produkt existiert nicht mehr im Inventar.');
                    return;
                }
                const quantity = parseFloat(rawItem.quantity);
                if (!quantity || quantity <= 0) {
                    alert(`Bitte gib für "${product.name}" eine Menge größer als 0 ein.`);
                    return;
                }
                const unit = rawItem.unit || product.unit || 'RM';
                const quantityInProductUnit = this.mengeInRM(quantity, unit) / (this.toRMFactor(product.unit) || 1);
                requestedByProduct.set(product.id, (requestedByProduct.get(product.id) || 0) + quantityInProductUnit);
                items.push({
                    id: rawItem.id || crypto.randomUUID(),
                    productId: product.id,
                    productName: product.name,
                    woodType: product.woodType || product.wood_type || '',
                    logLength: rawItem.logLength ?? product.logLength ?? null,
                    productUnit: product.unit || 'RM',
                    quantity: quantity,
                    unit: unit
                });
            }

            for (const [productId, needed] of requestedByProduct.entries()) {
                const product = this.products.find(p => p.id === productId);
                const verfuegbar = this.verfuegbareMenge(product, this.editingReservationId);
                if (needed > verfuegbar + 0.0001) {
                    alert(`❌ Nicht genügend verfügbarer Bestand für "${product.name}":\nLager: ${product.quantity} ${product.unit}\nDavon reserviert: ${this.reservierteMengeFuerProdukt(product.id, this.editingReservationId)} ${product.unit}\nVerfügbar: ${verfuegbar} ${product.unit}\nBenötigt: ${needed.toFixed(2)} ${product.unit}`);
                    return;
                }
            }

            const customer = this.newReservation.customerId
                ? this.customers.find(c => c.id === this.newReservation.customerId)
                : null;

            const editingTarget = this.editingReservationId
                ? this.reservations.find(r => r.id === this.editingReservationId)
                : null;
            if (this.editingReservationId && !editingTarget) {
                alert('Die zu bearbeitende Reservierung wurde nicht gefunden.');
                return;
            }

            let reminderAt = null;
            if (this.newReservation.reminderAt) {
                if (editingTarget && this.toDatetimeLocalValue(editingTarget.reminderAt) === this.newReservation.reminderAt) {
                    reminderAt = editingTarget.reminderAt || null;
                } else {
                    reminderAt = this.parseReminderInput(this.newReservation.reminderAt);
                    if (reminderAt === undefined) return;
                }
            }

            if (editingTarget) {
                editingTarget.customerId = customer ? customer.id : '';
                editingTarget.customerName = customer ? customer.name : (this.newReservation.customerName || '').trim();
                editingTarget.items = items;
                editingTarget.note = (this.newReservation.note || '').trim();
                if (reminderAt !== (editingTarget.reminderAt || null)) {
                    editingTarget.reminderAt = reminderAt;
                    editingTarget.reminderDismissed = false;
                    editingTarget.reminderDismissedAt = null;
                }
                editingTarget.updatedAt = new Date().toISOString();
                this.saveReservations();
                this.currentTime = Date.now();
                this.closeReservationModal();
                alert('✓ Reservierung geändert.');
                return;
            }

            const reservation = {
                id: crypto.randomUUID(),
                customerId: customer ? customer.id : '',
                customerName: customer ? customer.name : (this.newReservation.customerName || '').trim(),
                items: items,
                note: (this.newReservation.note || '').trim(),
                reminderAt: reminderAt,
                reminderDismissed: false,
                reminderDismissedAt: null,
                status: 'offen',
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };

            this.reservations.push(reservation);
            this.saveReservations();
            this.currentTime = Date.now();
            this.closeReservationModal();
            alert('✓ Reservierung angelegt. Die reservierten Mengen sind für neue Bestellungen gesperrt.');
        },

        async cancelReservation(reservation) {
            const name = reservation.customerName || 'ohne Kundenangabe';
            if (!confirm(`Reservierung für "${this.reservationItemsText(reservation)}" (${name}) freigeben?\nDie Mengen werden wieder für neue Bestellungen verfügbar.`)) return;
            
            const index = this.reservations.findIndex(r => r.id === reservation.id);
            if (index !== -1) {
                this.reservations[index].status = 'storniert';
                this.reservations[index].updatedAt = new Date().toISOString();
                this.saveReservations();
                alert('✓ Reservierung freigegeben.');
            }
        },

        // Reservierung in eine Bestellung überführen: Bestell-Modal vorausfüllen
        convertReservationToOrder(reservation) {
            const reservationItems = this.reservationItems(reservation);
            if (reservationItems.length === 0) {
                alert('Die Reservierung enthält keine Produkte.');
                return;
            }
            const missingProducts = reservationItems
                .map(item => ({ item, product: this.products.find(p => p.id === item.productId) }))
                .filter(entry => !entry.product);
            if (missingProducts.length > 0) {
                alert('Diese reservierten Produkte existieren nicht mehr im Inventar: ' +
                    missingProducts.map(entry => entry.item.productName || entry.item.productId).join(', '));
                return;
            }

            const customer = reservation.customerId
                ? this.customers.find(c => c.id === reservation.customerId)
                : null;
            const orderItems = reservationItems.map(item => {
                const product = this.products.find(p => p.id === item.productId);
                const pricePerUnit = parseFloat(this.getProductPrice(product, item.unit, item.logLength)) || 0;
                const quantity = parseFloat(item.quantity) || 0;
                return {
                    id: crypto.randomUUID(),
                    productId: product.id,
                    productName: product.name,
                    woodType: product.woodType || product.wood_type || '',
                    logLength: item.logLength ?? product.logLength ?? null,
                    quantity: quantity,
                    unit: item.unit,
                    pricePerUnit: pricePerUnit,
                    priceUnit: item.unit,
                    total: quantity * pricePerUnit
                };
            });
            const subtotal = orderItems.reduce((sum, item) => sum + item.total, 0);
            const deliveryCosts = customer ? (parseFloat(customer.deliveryCosts) || 0) : 0;

            this.newOrder = {
                ...emptyOrder(),
                customerId: customer ? customer.id : '',
                customerName: customer ? customer.name : (reservation.customerName || ''),
                customerAddress: customer ? (customer.address || '') : '',
                deliveryAddress: customer ? (customer.address || '') : '',
                items: orderItems,
                subtotal: subtotal,
                deliveryCosts: deliveryCosts,
                total: subtotal + deliveryCosts,
                paymentMethod: 'bar',
                paymentStatus: 'offen',
                deliveryDate: '',
                deliveryTime: '',
                status: 'neu',
                notes: reservation.note ? ('Reservierung: ' + reservation.note) : ''
            };

            this.applyCustomerDiscount(this.newOrder, customer);
            this.pendingConvertReservationId = reservation.id;
            this.showAddOrder = true;
            this.calculateOrderTotals();
        },

        // ========== QUICK ORDER (SCHNELLBESTELLUNG) ==========
        
        // Lade Kunden mit letzter Bestellung für Quick Order Modal
        loadQuickOrderCustomers() {
            // Kunden sortieren: die mit Bestellungen zuerst, alphabetisch danach
            this.quickOrderCustomers = this.customers.map(customer => {
                const customerOrders = this.orders
                    .filter(o => o.customerId === customer.id)
                    .sort((a, b) => new Date(b.deliveryDate) - new Date(a.deliveryDate));
                
                const lastOrder = customerOrders[0];
                
                return {
                    ...customer,
                    lastOrderDate: lastOrder ? this.formatDateGerman(lastOrder.deliveryDate) : null,
                    lastOrderId: lastOrder ? lastOrder.id : null
                };
            }).sort((a, b) => {
                // Kunden mit letzten Bestellungen zuerst
                if (a.lastOrderDate && !b.lastOrderDate) return -1;
                if (!a.lastOrderDate && b.lastOrderDate) return 1;
                return a.name.localeCompare(b.name);
            });
        },
        
        onQuickOrderCustomerSelect() {
            if (!this.selectedQuickOrderCustomer) {
                this.lastOrderForCustomer = null;
                return;
            }
            
            // Letzte Bestellung des Kunden finden
            const customerOrders = this.orders
                .filter(o => o.customerId === this.selectedQuickOrderCustomer.id)
                .sort((a, b) => new Date(b.deliveryDate) - new Date(a.deliveryDate));
            
            this.lastOrderForCustomer = customerOrders.length > 0 ? customerOrders[0] : null;
        },
        
        startNewQuickOrder() {
            if (!this.selectedQuickOrderCustomer) {
                alert('Bitte wähle einen Kunden aus.');
                return;
            }
            
            // Quick Order Daten vorbereiten
            const customer = this.selectedQuickOrderCustomer;
            
            this.quickOrderData = {
                customerId: customer.id,
                customerName: customer.name,
                customerAddress: customer.address || '',
                fulfillmentMethod: 'delivery',
                deliveryAddress: customer.address || '',
                items: [],
                subtotal: 0,
                deliveryCosts: parseFloat(customer.deliveryCosts) || 0,
                storageLocationIndex: this.defaultOrderStorageLocation(),
                total: 0,
                paymentMethod: 'bar',
                paymentStatus: 'offen',
                deliveryDate: new Date().toISOString().split('T')[0],
                deliveryTime: '',
                status: 'neu',
                notes: customer.notes || ''
            };
            
            // Wenn letzte Bestellung existiert, diese laden
            if (this.lastOrderForCustomer) {
                // Items kopieren (ohne IDs damit sie neu sind); Preise vom aktuellen Produktstand übernehmen
                this.quickOrderData.items = this.lastOrderForCustomer.items.map(item => {
                    const product = this.products.find(p => p.id === item.productId);
                    const currentPrice = product
                        ? this.getProductPrice(product, item.unit, item.logLength)
                        : item.pricePerUnit;
                    return {
                        productId: item.productId,
                        productName: item.productName,
                        woodType: item.woodType,
                        logLength: item.logLength,
                        quantity: item.quantity,
                        unit: item.unit,
                        pricePerUnit: currentPrice,
                        total: item.quantity * (parseFloat(currentPrice) || 0)
                    };
                });
                
                // Lieferadresse von Kunde übernehmen (kann geändert werden)
                if (!this.isPickup(this.lastOrderForCustomer)) {
                    this.quickOrderData.deliveryAddress = this.lastOrderForCustomer.deliveryAddress || customer.address;
                    this.quickOrderData.deliveryTime = this.lastOrderForCustomer.deliveryTime || '';
                    this.quickOrderData.deliveryCosts = parseFloat(this.lastOrderForCustomer.deliveryCosts) || 0;
                }
                this.quickOrderData.paymentMethod = this.lastOrderForCustomer.paymentMethod || 'bar';
            }
            
            this.applyCustomerDiscount(this.quickOrderData, customer);
            this.calculateQuickOrderTotals();
            
            // Zu Schritt 2 wechseln
            this.quickOrderStep = 2;
        },
        
        resetQuickOrder() {
            this.quickOrderStep = 1;
            this.selectedQuickOrderCustomer = null;
            this.lastOrderForCustomer = null;
            this.quickOrderData = {
                customerId: '',
                customerName: '',
                customerAddress: '',
                deliveryAddress: '',
                items: [],
                subtotal: 0,
                deliveryCosts: 0,
                total: 0,
                paymentMethod: 'bar',
                paymentStatus: 'offen',
                deliveryDate: '',
                deliveryTime: '',
                status: 'neu',
                notes: ''
            };
        },
        
        changeQuickOrderCustomer() {
            this.resetQuickOrder();
        },
        
        addQuickOrderProduct() {
            if (this.products.length === 0) {
                alert('Keine Produkte im Lager. Bitte zuerst Produkte anlegen.');
                return;
            }
            
            // Erstes Produkt als Default nehmen
            const product = this.products[0];
            
            this.quickOrderData.items.push({
                productId: product.id,
                productName: product.name,
                woodType: product.woodType,
                logLength: this.customerOrderPreferences(this.selectedQuickOrderCustomer).preferredLogLength || product.logLength,
                quantity: 1,
                unit: 'SRM',
                pricePerUnit: 0,
                total: 0
            });
            
            this.calculateQuickOrderTotals();
        },
        
        removeQuickOrderItem(index) {
            this.quickOrderData.items.splice(index, 1);
            this.calculateQuickOrderTotals();
        },
        
        onQuickOrderPriceChange(item) {
            // Manuell gesetzter Preis (z. B. Rabatt) wird bei Neuberechnung nicht überschrieben
            item.priceAdjusted = true;
            item.pricePerUnit = parseFloat(item.pricePerUnit) || 0;
            this.calculateQuickOrderTotals();
        },
        
        getProductPrice(product, unit, logLength = null) {
            // Preis aus priceLengths holen wenn vorhanden, sonst Basis-Preis
            const length = logLength !== null ? logLength : product.logLength;
            if (product.priceLengths && product.priceLengths[length]) {
                const lengthPrices = product.priceLengths[length];
                const srm = parseFloat(lengthPrices.srm) || 0;
                const rm = parseFloat(lengthPrices.rm) || 0;
                // Fehlt die Einheit, aus der anderen umrechnen (1 SRM = 1.42 RM)
                if (unit === 'SRM') {
                    if (srm) return srm;
                    if (rm) return rm * 1.42;
                } else if (unit === 'RM') {
                    if (rm) return rm;
                    if (srm) return srm / 1.42;
                } else if (unit === 'FM') {
                    if (rm) return rm * 1.42;
                    if (srm) return srm * 2.0164; // 1.42 × 1.42
                }
            }
            return parseFloat(product.price) || 0;
        },
        
        calculateQuickOrderSubtotal() {
            let subtotal = 0;
            this.quickOrderData.items.forEach(item => {
                // Manuell angepassten Positionspreis verwenden (z. B. Rabatt), sonst neu berechnen
                const price = (item.priceAdjusted && item.pricePerUnit !== undefined && item.pricePerUnit !== null)
                    ? parseFloat(item.pricePerUnit) || 0
                    : this.getProductPriceByItemId(item);
                item.pricePerUnit = price;
                item.total = (parseFloat(item.quantity) || 0) * price;
                subtotal += item.total;
            });
            this.quickOrderData.subtotal = subtotal;
            return subtotal;
        },
        
        getProductPriceByItemId(item) {
            const product = this.products.find(p => p.id === item.productId);
            if (!product) return parseFloat(item.pricePerUnit) || 0;
            return this.getProductPrice(product, item.unit, item.logLength ?? null);
        },
        
        calculateQuickOrderTotal() {
            const subtotal = this.calculateQuickOrderSubtotal();
            this.quickOrderData.total = this.calculateDiscountedTotal(this.quickOrderData, subtotal);
            return this.quickOrderData.total;
        },
        
        calculateQuickOrderTotals() {
            this.calculateQuickOrderTotal();
        },
        
        async submitQuickOrder() {
            // Validierung
            if (!this.quickOrderData.customerId) {
                alert('Kein Kunde ausgewählt.');
                return;
            }
            
            if (this.quickOrderData.items.length === 0) {
                alert('Bitte füge mindestens ein Produkt hinzu.');
                return;
            }
            
            const fulfillment = this.fulfillmentFields(this.quickOrderData);
            if (!this.isPickup(this.quickOrderData) && !fulfillment.deliveryAddress) {
                alert('Bitte gib eine Lieferadresse an.');
                return;
            }
            if (!this.quickOrderData.deliveryDate) {
                alert('Bitte wähle einen Termin.');
                return;
            }
            
            // Lagerbestand prüfen und anpassen
            const toRM = { 'FM': 1.42, 'RM': 1, 'SRM': 1 / 1.42 };
            
            for (const item of this.quickOrderData.items) {
                const productIndex = this.products.findIndex(p => p.id === item.productId);
                if (productIndex !== -1) {
                    const quantityInProductUnit = (parseFloat(item.quantity) || 0) * toRM[item.unit] / toRM[this.products[productIndex].unit];
                    const reserviert = this.reservierteMengeFuerProdukt(this.products[productIndex].id);
                    const verfuegbar = Math.max(0, this.products[productIndex].quantity - reserviert);
                    
                    if (verfuegbar < quantityInProductUnit - 0.0001) {
                        alert(`❌ Nicht genügend verfügbarer Bestand für "${this.products[productIndex].name}":\nLager: ${this.products[productIndex].quantity} ${this.products[productIndex].unit}\nDavon reserviert: ${reserviert} ${this.products[productIndex].unit}\nVerfügbar: ${verfuegbar.toFixed(1)} ${this.products[productIndex].unit}`);
                        return;
                    }
                    
                    this.products[productIndex].quantity = Math.round((this.products[productIndex].quantity - quantityInProductUnit) * 10) / 10;
                }
            }
            
            this.calculateQuickOrderTotals();
            // Bestellung erstellen
            const newOrder = {
                id: crypto.randomUUID(),
                customerId: this.quickOrderData.customerId,
                customerName: this.quickOrderData.customerName,
                customerAddress: this.quickOrderData.customerAddress,
                ...fulfillment,
                items: [...this.quickOrderData.items],
                subtotal: this.quickOrderData.subtotal,
                storageLocationIndex: this.validStorageLocationIndex(this.quickOrderData.storageLocationIndex),
                discount: Number(this.quickOrderData.discount) || 0,
                discountPerSrm: this.quickOrderData.discountPerSrm,
                total: this.quickOrderData.total,
                paymentMethod: this.quickOrderData.paymentMethod,
                paymentStatus: this.quickOrderData.paymentStatus,
                deliveryDate: this.quickOrderData.deliveryDate,
                deliveryTime: this.quickOrderData.deliveryTime,
                status: this.quickOrderData.status,
                notes: this.quickOrderData.notes,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };
            
            // Drive Edition: lokal speichern
            this.orders.push(newOrder);
            this.saveOrders();
            this.saveProducts();
            scheduleDriveSync();
            
            // Stats aktualisieren
            this.inventoryCount = this.products.length;
            this.totalValue = this.calculateTotalValue();
            
            // Activity Feed wird automatisch aktualisiert durch computed property
            
            alert('✅ Schnellbestellung erstellt!');
            
            // Modal schließen und zurücksetzen
            this.showQuickOrderModal = false;
            this.resetQuickOrder();
        },

        updateOrderStatus(order, newStatus) {
            const index = this.orders.findIndex(o => o.id === order.id);
            if (index !== -1 && newStatus) {
                this.orders[index].status = newStatus;
                // Statusänderung für Activity-Feed protokollieren
                const now = new Date().toISOString();
                this.orders[index].statusUpdatedAt = now;
                
                // Drive Edition: lokal speichern
                this.saveOrders();
                scheduleDriveSync();
                
                alert('✓ Status aktualisiert: ' + newStatus);
            }
        },

        async previewLocation(inputId, previewId) {
            const address = this[inputId.replace('MapPreview', '')];
            if (!address || !address.trim()) {
                alert('Bitte geben Sie zuerst eine Adresse oder Koordinaten ein.');
                return;
            }

            const previewDiv = document.getElementById(previewId);
            if (!previewDiv) return;

            // Lade-Indikator anzeigen
            previewDiv.innerHTML = '<p style="text-align:center;padding:20px;">🗺️ Lade Karte...</p>';

            try {
                // Koordinaten ermitteln
                let coords;
                
                // Prüfen ob es bereits Koordinaten sind
                const coordMatch = address.match(
                    /(-?\d+[,.]?\d*)°?\s*[NS]?\s*,\s*(-?\d+[,.]?\d*)°?\s*[OW]?\s*/i
                );
                
                if (coordMatch) {
                    let lat = parseFloat(coordMatch[1].replace(',', '.'));
                    let lon = parseFloat(coordMatch[2].replace(',', '.'));
                    
                    const upperAddress = address.toUpperCase();
                    
                    if (upperAddress.includes('S') && !upperAddress.includes('N')) {
                        lat = -Math.abs(lat);
                    } else {
                        lat = Math.abs(lat);
                    }
                    
                    if (upperAddress.includes('W') && !upperAddress.includes('O') && !upperAddress.includes('E')) {
                        lon = -Math.abs(lon);
                    } else {
                        lon = Math.abs(lon);
                    }
                    
                    coords = { lat, lon };
                } else {
                    // Geocoding für normale Adresse
                    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`;
                    const response = await fetch(url, {
                        headers: {
                            'Accept-Language': 'de',
                            'User-Agent': 'FireWoodFlow/1.0'
                        }
                    });
                    
                    if (!response.ok) throw new Error('Geocoding fehlgeschlagen');
                    
                    const data = await response.json();
                    if (data.length === 0) throw new Error('Adresse nicht gefunden');
                    
                    coords = {
                        lat: parseFloat(data[0].lat),
                        lon: parseFloat(data[0].lon)
                    };
                }

                // OpenStreetMap Static Map als Bild einbetten
                const mapUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${coords.lon - 0.01},${coords.lat - 0.01},${coords.lon + 0.01},${coords.lat + 0.01}&layer=mapnik&marker=${coords.lat},${coords.lon}`;
                
                previewDiv.innerHTML = `
                    <iframe 
                        src="${mapUrl}" 
                        width="100%" 
                        height="250" 
                        style="border:1px solid #ccc;border-radius:8px;"
                        loading="lazy"
                    ></iframe>
                    <p style="text-align:center;margin-top:10px;font-size:0.9em;color:#6B5D52;">
                        📍 ${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}
                    </p>
                `;

            } catch (error) {
                console.error('Fehler beim Laden der Karte:', error);
                previewDiv.innerHTML = `<p style="color:#C0392B;text-align:center;">❌ Fehler: ${error.message}</p>`;
            }
        },

        async previewStorageLocation(address) {
            if (!address || !address.trim()) {
                alert('Dieser Lagerplatz hat keine Adresse hinterlegt.');
                return;
            }

            // Modal mit Kartenvorschau erstellen
            const modal = document.createElement('div');
            modal.className = 'modal-overlay';
            modal.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;z-index:10000;';
            modal.onclick = () => document.body.removeChild(modal);

            const modalContent = document.createElement('div');
            modalContent.className = 'modal-content';
            modalContent.style.cssText = 'max-width:600px;width:90%;padding:20px;background:white;border-radius:12px;box-shadow:0 4px 20px rgba(0,0,0,0.3);';
            modalContent.onclick = (e) => e.stopPropagation();

            modalContent.innerHTML = `
                <h2 style="margin-bottom:15px;color:#4A3728;">🗺️ Lagerplatz Vorschau</h2>
                <div id="storageMapPreviewModal" style="min-height:250px;"></div>
                <button onclick="this.closest('.modal-overlay').remove()" style="margin-top:15px;padding:10px 20px;background:#8B4513;color:white;border:none;border-radius:6px;cursor:pointer;">Schließen</button>
            `;

            modal.appendChild(modalContent);
            document.body.appendChild(modal);

            // Karte laden
            const previewDiv = document.getElementById('storageMapPreviewModal');
            previewDiv.innerHTML = '<p style="text-align:center;padding:20px;">🗺️ Lade Karte...</p>';

            try {
                // Koordinaten ermitteln
                let coords;
                
                const coordMatch = address.match(
                    /(-?\d+[,.]?\d*)°?\s*[NS]?\s*,\s*(-?\d+[,.]?\d*)°?\s*[OW]?\s*/i
                );
                
                if (coordMatch) {
                    let lat = parseFloat(coordMatch[1].replace(',', '.'));
                    let lon = parseFloat(coordMatch[2].replace(',', '.'));
                    
                    const upperAddress = address.toUpperCase();
                    
                    if (upperAddress.includes('S') && !upperAddress.includes('N')) {
                        lat = -Math.abs(lat);
                    } else {
                        lat = Math.abs(lat);
                    }
                    
                    if (upperAddress.includes('W') && !upperAddress.includes('O') && !upperAddress.includes('E')) {
                        lon = -Math.abs(lon);
                    } else {
                        lon = Math.abs(lon);
                    }
                    
                    coords = { lat, lon };
                } else {
                    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`;
                    const response = await fetch(url, {
                        headers: {
                            'Accept-Language': 'de',
                            'User-Agent': 'FireWoodFlow/1.0'
                        }
                    });
                    
                    if (!response.ok) throw new Error('Geocoding fehlgeschlagen');
                    
                    const data = await response.json();
                    if (data.length === 0) throw new Error('Adresse nicht gefunden');
                    
                    coords = {
                        lat: parseFloat(data[0].lat),
                        lon: parseFloat(data[0].lon)
                    };
                }

                const mapUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${coords.lon - 0.01},${coords.lat - 0.01},${coords.lon + 0.01},${coords.lat + 0.01}&layer=mapnik&marker=${coords.lat},${coords.lon}`;
                
                previewDiv.innerHTML = `
                    <iframe 
                        src="${mapUrl}" 
                        width="100%" 
                        height="300" 
                        style="border:1px solid #ccc;border-radius:8px;"
                        loading="lazy"
                    ></iframe>
                    <p style="text-align:center;margin-top:10px;font-size:0.9em;color:#6B5D52;">
                        📍 ${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}
                    </p>
                `;

            } catch (error) {
                console.error('Fehler beim Laden der Karte:', error);
                previewDiv.innerHTML = `<p style="color:#C0392B;text-align:center;">❌ Fehler: ${error.message}</p>`;
            }
        },

        // ===== Google Drive Sync UI-Methoden =====
        refreshDriveStatus() {
            if (typeof DriveSync === 'undefined') {
                this.driveConfigured = false;
                this.driveConnected = false;
                return;
            }
            this.driveConfigured = DriveSync.isConfigured();
            this.driveConnected = DriveSync.isConnected();
            this.driveEmail = DriveSync.connectedEmail() || '';
            this.driveClientIdInput = DriveSync.clientId() || '';
        },

        saveDriveClientId() {
            const id = (this.driveClientIdInput || '').trim();
            if (!id || !id.includes('.apps.googleusercontent.com')) {
                alert('Bitte eine gültige OAuth Client-ID eingeben (Format: xxx.apps.googleusercontent.com). Siehe docs/DRIVE_SETUP.md.');
                return;
            }
            if (typeof DriveSync === 'undefined') { alert('drive-sync.js nicht geladen.'); return; }
            DriveSync.setClientId(id);
            this.refreshDriveStatus();
            this.driveStatusMessage = '✓ Client-ID gespeichert. Jetzt "Mit Google Drive verbinden" klicken.';
        },

        async connectDrive() {
            if (typeof DriveSync === 'undefined') { alert('drive-sync.js nicht geladen.'); return; }
            this.driveStatusMessage = '⏳ Verbinde mit Google...';
            try {
                const email = await DriveSync.connect();
                this.refreshDriveStatus();
                this.driveStatusMessage = '✓ Verbunden mit ' + (email || 'Google Drive') + '. Starte ersten Sync...';
                const result = await DriveSync.syncAfterConnect();
                this.driveStatusMessage = '✓ ' + result.message;
                if (result.needsReload) {
                    setTimeout(() => window.location.reload(), 1500);
                }
            } catch (e) {
                this.refreshDriveStatus();
                this.driveStatusMessage = '❌ ' + e.message;
            }
        },

        async syncDriveNow() {
            if (typeof DriveSync === 'undefined') return;
            this.driveStatusMessage = '⏳ Synchronisiere...';
            try {
                const result = await DriveSync.syncNow();
                this.driveStatusMessage = '✓ ' + result;
                if (result && result.includes('ersetzt')) {
                    setTimeout(() => window.location.reload(), 1500);
                }
            } catch (e) {
                this.driveStatusMessage = '❌ ' + e.message;
                // Token könnte abgelaufen sein — Status aktualisieren
                this.refreshDriveStatus();
            }
        },

        async disconnectDrive() {
            if (typeof DriveSync === 'undefined') return;
            if (!confirm('Verbindung zu Google Drive trennen? Deine lokalen Daten bleiben erhalten, es wird nur nicht mehr synchronisiert.')) return;
            await DriveSync.disconnect();
            this.refreshDriveStatus();
            this.driveStatusMessage = '✓ Verbindung getrennt. Lokale Daten bleiben erhalten.';
        },

        // Settings Methoden
        handleChangePassword() {
            alert('Drive Edition: Es gibt kein Passwort — deine Daten liegen lokal auf diesem Gerät.');
        },

        handleResetApp() {
            if (confirm('ACHTUNG: Dies löscht ALLE lokalen Daten!\n\n• Alle Produkte\n• Alle Kunden\n• Alle Bestellungen\n\nFirmeneinstellungen bleiben erhalten.\n\nBist du sicher? Dies kann nicht rückgängig gemacht werden.')) {
                // localStorage keys für Daten löschen
                localStorage.removeItem('firewoodflow_products');
                localStorage.removeItem('firewoodflow_customers');
                localStorage.removeItem('firewoodflow_orders');
                
                // App neu laden um leere Daten zu laden
                alert('✓ App wurde auf Werkseinstellungen zurückgesetzt.\n\nDie Seite wird jetzt neu geladen.');
                window.location.reload();
            }
        },

        handleDeleteAccount() {
            alert('Drive Edition: Es gibt kein Konto. Nutze "App auf Werkseinstellungen zurücksetzen" um lokale Daten zu löschen.');
        },

        async handleLogout() {
            // Drive Edition: Kein Login — nur Sync-Status zeigen
            alert('Drive Edition: Es gibt keine Anmeldung. Deine Daten liegen auf diesem Gerät und werden mit Google Drive synchronisiert.');
        },

        // Expense Management Methods
        async addExpense() {
            if (!this.newExpense.amount || parseFloat(this.newExpense.amount) <= 0) {
                alert('Bitte einen gültigen Betrag eingeben.');
                return;
            }

            if (!this.newExpense.date) {
                this.newExpense.date = new Date().toISOString().split('T')[0];
            }

            const expense = {
                id: Date.now().toString(),
                amount: parseFloat(this.newExpense.amount),
                category: this.newExpense.category,
                description: this.newExpense.description || 'Ohne Beschreibung',
                date: this.newExpense.date,
                notes: this.newExpense.notes || '',
                storageLocationIndex: this.newExpense.storageLocationIndex !== '' ? parseInt(this.newExpense.storageLocationIndex) : null
            };

            // Drive Edition: lokal speichern
            this.expenses.push(expense);
            this.saveExpenses();
            scheduleDriveSync();

            // Reset form
            this.newExpense = {
                amount: '',
                category: 'fuel',
                description: '',
                date: '',
                notes: ''
            };
            this.showAddExpense = false;

            alert('✓ Ausgabe erfolgreich erfasst!');
        },

        async deleteExpense(expense) {
            if (confirm(`Ausgabe "${expense.description}" für ${this.formatCurrency(expense.amount)} löschen?`)) {
                // Drive Edition: lokal löschen
                this.expenses = this.expenses.filter(e => e.id !== expense.id);
                this.saveExpenses();
                scheduleDriveSync();
            }
        },

        saveExpenses() {
            localStorage.setItem('firewoodflow_expenses', JSON.stringify(this.expenses));
            scheduleDriveSync();
        },

        async createInventoryExpense(product, userId) {
            // Erstellt automatisch eine Ausgabe beim Anlegen eines Produkts
            const totalValue = (parseFloat(product.quantity) || 0) * (parseFloat(product.price) || 0);
            
            if (totalValue <= 0) return; // Keine Ausgabe bei Wert 0
            
            const expense = {
                id: 'inv-' + Date.now().toString(),
                amount: totalValue,
                quantity: parseFloat(product.quantity) || 0, // ursprünglich eingekaufte Menge (für Backfill)
                category: 'material',
                description: `Wareneinkauf: ${product.name} (${product.quantity} ${product.unit})`,
                date: product.purchase_date || new Date().toISOString().split('T')[0],
                notes: `Automatisch erstellt beim Anlegen von Produkt "${product.name}"`,
                storageLocationIndex: product.storageLocationIndex !== undefined ? product.storageLocationIndex : null,
                storage_location_index: product.storageLocationIndex !== undefined ? product.storageLocationIndex : null,
                is_inventory_purchase: true,
                product_id: product.id
            };
            
            // IMMER zuerst lokal speichern (für sofortige UI-Aktualisierung)
            this.expenses.push(expense);
            this.saveExpenses();
            scheduleDriveSync();
            console.log('✓ Automatische Ausgabe für Wareneinkauf erstellt (local):', expense.description);
        },

        createInventoryExpenseLocal(product) {
            // Lokale Version für Offline/LocalStorage-Modus
            const totalValue = (parseFloat(product.quantity) || 0) * (parseFloat(product.price) || 0);
            
            if (totalValue <= 0) return;
            
            const expense = {
                id: 'inv-' + Date.now().toString(),
                amount: totalValue,
                quantity: parseFloat(product.quantity) || 0, // ursprünglich eingekaufte Menge (für Backfill)
                category: 'material',
                description: `Wareneinkauf: ${product.name} (${product.quantity} ${product.unit})`,
                date: product.purchase_date || new Date().toISOString().split('T')[0],
                notes: `Automatisch erstellt beim Anlegen von Produkt "${product.name}"`,
                storageLocationIndex: product.storage_location_index !== undefined ? product.storage_location_index : null,
                storage_location_index: product.storage_location_index !== undefined ? product.storage_location_index : null,
                is_inventory_purchase: true,
                product_id: product.id
            };
            
            this.expenses.push(expense);
            this.saveExpenses();
            console.log('✓ Automatische Ausgabe für Wareneinkauf erstellt (local):', expense.description);
        },

        backfillInitialQuantities() {
            // Ermittelt initial_quantity rückwirkend für Produkte ohne dieses Feld.
            // Quelle: beschreibung des Wareneinkaufs ("Wareneinkauf: Name (12.5 RM)")
            // bzw. dessen quantity-Feld (neuere Wareneinkäufe speichern es direkt).
            let backfilled = 0;
            for (const product of this.products) {
                if (product.initial_quantity !== undefined && product.initial_quantity !== null && product.initial_quantity !== '') continue;

                const expense = this.expenses.find(e =>
                    (e.product_id === product.id || e.productId === product.id) &&
                    (e.is_inventory_purchase === true || e.isInventoryPurchase === true)
                );
                if (!expense) continue;

                // 1. Direkt gespeicherte Menge im Wareneinkauf (bevorzugt)
                let initial = parseFloat(expense.quantity);
                // 2. Fallback: Menge aus der Beschreibung parsen
                if (!initial || isNaN(initial)) {
                    const desc = expense.description || '';
                    const m = desc.match(new RegExp('\\(([\\d.,]+)\\s*(' + (product.unit || '') + ')\\)', 'i'));
                    if (m) {
                        initial = parseFloat(m[1].replace(',', '.'));
                    }
                }

                if (initial && !isNaN(initial) && initial > 0) {
                    product.initial_quantity = initial;
                    product.initialQuantity = initial;
                    backfilled++;
                }
            }

            if (backfilled > 0) {
                this.saveProducts();
                scheduleDriveSync();
                console.log(`✓ ${backfilled} Produkte mit ursprünglicher Einkaufsmenge ergänzt`);
            }
        },

        async createMissingInventoryExpenses() {
            // Erstellt rückwirkend Wareneinkäufe für alle bestehenden Produkte ohne Ausgabe
            let createdCount = 0;
            
            for (const product of this.products) {
                // Prüfen ob bereits eine Wareneinkauf-Ausgabe existiert (beide Feldnamen prüfen)
                const existingExpense = this.expenses.find(e => 
                    (e.product_id === product.id || e.productId === product.id) && 
                    (e.is_inventory_purchase === true || e.isInventoryPurchase === true)
                );
                
                if (!existingExpense && product.quantity > 0 && product.price > 0) {
                    // Keine Ausgabe vorhanden → erstellen
                    const totalValue = parseFloat(product.quantity) * parseFloat(product.price);
                    
                    // Lagerort-Index aus Produkt lesen (beide Varianten prüfen)
                    const storageLoc = product.storageLocationIndex !== undefined ? product.storageLocationIndex : 
                                       product.storage_location_index !== undefined ? product.storage_location_index : null;
                    
                    const expense = {
                        id: 'inv-missing-' + product.id + '-' + Date.now().toString(),
                        amount: totalValue,
                        category: 'material',
                        description: `Wareneinkauf (nachgetragen): ${product.name} (${product.quantity} ${product.unit})`,
                        date: product.purchase_date || product.created_at?.split('T')[0] || new Date().toISOString().split('T')[0],
                        notes: `Rückwirkend erstellt für bestehendes Produkt "${product.name}"`,
                        storageLocationIndex: storageLoc,
                        storage_location_index: storageLoc,
                        is_inventory_purchase: true,
                        product_id: product.id
                    };
                    
                    this.expenses.push(expense);
                    createdCount++;
                    console.log('✓ Nachgetragener Wareneinkauf:', expense.description, 'Lagerort:', storageLoc);
                }
            }
            
            if (createdCount > 0) {
                this.saveExpenses();
                console.log(`✅ ${createdCount} Wareneinkäufe nachträglich erstellt`);
                
                // Prüfen ob Meldung schon angezeigt wurde (localStorage Flag)
                const alreadyShown = localStorage.getItem('firewoodflow_missing_expenses_shown');
                
                if (!alreadyShown) {
                    // Nur einmalig anzeigen
                    localStorage.setItem('firewoodflow_missing_expenses_shown', 'true');
                    alert(`ℹ️ ${createdCount} Wareneinkäufe für bestehende Produkte wurden nachträglich als Ausgaben erfasst.`);
                }
            }
        },

        async repairInventoryExpenseStorageLocations() {
            // Repariert bestehende Wareneinkäufe ohne oder mit falschem Lagerort
            let repairedCount = 0;
            
            for (const expense of this.expenses) {
                // Nur Wareneinkäufe prüfen
                if (expense.is_inventory_purchase !== true && !expense.product_id) {
                    continue;
                }
                
                // Produkt finden das zu dieser Ausgabe gehört
                const product = this.products.find(p => p.id === expense.product_id || p.id === expense.productId);
                
                if (product) {
                    // Lagerort aus Produkt lesen (beide Varianten prüfen)
                    const correctStorageLoc = product.storageLocationIndex !== undefined ? product.storageLocationIndex : 
                                              product.storage_location_index !== undefined ? product.storage_location_index : null;
                    
                    // Aktuelle Lagerorte der Ausgabe prüfen (beide Varianten)
                    const currentStorageLoc = expense.storageLocationIndex !== undefined ? expense.storageLocationIndex : 
                                              expense.storage_location_index !== undefined ? expense.storage_location_index : null;
                    
                    // Reparieren wenn Lagerort fehlt oder falsch ist
                    if (correctStorageLoc !== null && correctStorageLoc !== undefined && currentStorageLoc !== correctStorageLoc) {
                        expense.storageLocationIndex = correctStorageLoc;
                        expense.storage_location_index = correctStorageLoc;
                        repairedCount++;
                        console.log(`✓ Wareneinkauf repariert: "${expense.description}" - Lagerort: ${correctStorageLoc}`);
                    }
                }
            }
            
            if (repairedCount > 0) {
                this.saveExpenses();
                console.log(`✅ ${repairedCount} Wareneinkäufe mit Lagerorten repariert`);
            }
        },

        getCategoryName(category) {
            const names = {
                fuel: 'Sprit',
                maintenance: 'Wartung',
                insurance: 'Versicherung',
                material: 'Material',
                tools: 'Werkzeuge',
                office: 'Büro',
                other: 'Sonstiges'
            };
            return names[category] || category;
        },

        getCategoryIcon(category) {
            const icons = {
                fuel: '⛽',
                maintenance: '🔧',
                insurance: '📋',
                material: '🪵',
                tools: '🔨',
                office: '📁',
                other: '📦'
            };
            return icons[category] || '📦';
        },

        formatDate(dateStr) {
            if (!dateStr) return '';
            const date = new Date(dateStr);
            return date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
        },

        // Helper Methoden für Bestellungen
        getStatusLabel(status) {
            const labels = {
                'neu': '🆕 Neu',
                'bestaetigt': '✓ Bestätigt',
                'in_lieferung': '🚚 In Lieferung',
                'abgeschlossen': '✅ Abgeschlossen',
                'storniert': '❌ Storniert'
            };
            return labels[status] || status;
        },

        getPaymentMethodLabel(method) {
            const labels = {
                'bar': '💵 Bar',
                'ueberweisung': '🏦 Überweisung',
                'paypal': '📱 PayPal'
            };
            return labels[method] || method;
        },

        getPaymentStatusLabel(status) {
            const labels = {
                'offen': '⏳ Offen',
                'bezahlt': '✓ Bezahlt',
                'teilweise': '◐ Teilweise'
            };
            return labels[status] || status;
        },

        formatDeliveryDate(date, time) {
            if (!date) return 'Kein Datum';
            const d = new Date(date);
            const dateStr = d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
            if (!time || time === '') return dateStr;
            // Zeit im Format HH:MM anzeigen
            return `${dateStr} • ${time} Uhr`;
        },

        // Delivery Planning Methods
        initWeekStart() {
            // Set current week to Monday of this week
            const now = new Date();
            const day = now.getDay();
            const diff = now.getDate() - day + (day === 0 ? -6 : 1); // Adjust when day is Sunday
            const monday = new Date(now.setDate(diff));
            monday.setHours(0, 0, 0, 0);
            this.currentWeekStart = monday.toISOString().split('T')[0];
            
            // Select today by default
            this.selectedDay = new Date().toISOString().split('T')[0];
        },

        previousWeek() {
            const date = new Date(this.currentWeekStart);
            date.setDate(date.getDate() - 7);
            this.currentWeekStart = date.toISOString().split('T')[0];
            this.selectedDay = null;
        },

        nextWeek() {
            const date = new Date(this.currentWeekStart);
            date.setDate(date.getDate() + 7);
            this.currentWeekStart = date.toISOString().split('T')[0];
            this.selectedDay = null;
        },

        goToCurrentWeek() {
            this.initWeekStart();
        },

        selectDay(date) {
            this.selectedDay = date;
        },

        isToday(dateStr) {
            const today = new Date().toISOString().split('T')[0];
            return dateStr === today;
        },

        formatWeekStart(dateStr) {
            const date = new Date(dateStr);
            return date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
        },

        formatWeekEnd(dateStr) {
            const date = new Date(dateStr);
            date.setDate(date.getDate() + 6);
            return date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
        },

        formatFullDate(dateStr) {
            const date = new Date(dateStr);
            return date.toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
        },

        optimizeRoute() {
            // Simple optimization: Sort by time, then create Google Maps route
            if (this.selectedDayOrders.length === 0) return;
            
            // Sort orders by delivery time
            const sorted = [...this.selectedDayOrders].sort((a, b) => {
                const timeA = a.deliveryTime || '23:59';
                const timeB = b.deliveryTime || '23:59';
                return timeA.localeCompare(timeB);
            });
            
            // Assign optimized positions
            sorted.forEach((order, idx) => {
                order.optimizedPosition = idx + 1;
            });
            
            // Open Google Maps with all stops
            const addresses = sorted.map(o => encodeURIComponent(o.deliveryAddress)).join('/');
            const startAddress = encodeURIComponent(this.companyAddress || this.storageLocations[0]?.address || '');
            
            const mapsUrl = `https://www.google.com/maps/dir/${startAddress}/${addresses}`;
            window.open(mapsUrl, '_blank');
            
            alert(`✓ Route optimiert! ${sorted.length} Stopps in Google Maps geöffnet.`);
        },

        printDeliveryList() {
            // Create printable version
            const printWindow = window.open('', '_blank');
            const orders = this.selectedDayOrders.sort((a, b) => {
                const timeA = a.deliveryTime || '23:59';
                const timeB = b.deliveryTime || '23:59';
                return timeA.localeCompare(timeB);
            });
            
            let html = `
<!DOCTYPE html>
<html lang="de">
<head>
    <meta charset="UTF-8">
    <title>Lieferliste - ${this.formatFullDate(this.selectedDay)}</title>
    <style>
        body { font-family: Arial, sans-serif; padding: 20px; }
        h1 { color: #8B7355; border-bottom: 3px solid #8B7355; padding-bottom: 10px; }
        .header { margin-bottom: 30px; }
        .stats { display: flex; gap: 30px; margin: 20px 0; background: #f5f5f5; padding: 15px; border-radius: 8px; }
        .stat { text-align: center; }
        .stat-value { font-size: 1.5em; font-weight: bold; color: #8B7355; }
        .stat-label { font-size: 0.9em; color: #666; }
        .delivery { border: 2px solid #ddd; border-radius: 8px; padding: 15px; margin: 15px 0; page-break-inside: avoid; }
        .delivery-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
        .position { background: #8B7355; color: white; width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: bold; }
        .time { font-size: 1.2em; font-weight: bold; }
        .customer { font-size: 1.1em; font-weight: bold; }
        .address { color: #666; margin: 8px 0; }
        .items { background: #f9f9f9; padding: 10px; border-radius: 4px; margin: 10px 0; }
        .total { font-size: 1.1em; font-weight: bold; color: #8B7355; text-align: right; }
        @media print { body { padding: 0; } .no-print { display: none; } }
    </style>
</head>
<body>
    <div class="header">
        <h1>🚚 Lieferliste - ${this.companyName}</h1>
        <p><strong>Datum:</strong> ${this.formatFullDate(this.selectedDay)}</p>
    </div>
    
    <div class="stats">
        <div class="stat">
            <div class="stat-value">${orders.length}</div>
            <div class="stat-label">Lieferungen</div>
        </div>
        <div class="stat">
            <div class="stat-value">${this.calculateTotalDistance().toFixed(1)} km</div>
            <div class="stat-label">Gesamt-Strecke</div>
        </div>
        <div class="stat">
            <div class="stat-value">${this.earliestDeliveryTime()}</div>
            <div class="stat-label">Erster Start</div>
        </div>
    </div>
    
    <h2>Lieferroute</h2>
`;
            
            orders.forEach((order, idx) => {
                html += `
<div class="delivery">
    <div class="delivery-header">
        <span class="position">${idx + 1}</span>
        <span class="time">${this.formatTime(order.deliveryTime)}</span>
        <span class="customer">${order.customerName}</span>
    </div>
    <div class="address">📍 ${order.deliveryAddress}</div>
    <div class="items">
        ${order.items.map(item => `<div>• ${item.quantity} ${item.unit} ${item.productName} (${item.logLength}cm)</div>`).join('')}
    </div>
    <div class="total">💶 ${this.formatCurrency(order.total)}</div>
</div>
`;
            });
            
            html += `
    <div class="no-print" style="margin-top: 30px; text-align: center;">
        <button onclick="window.print()" style="padding: 15px 30px; font-size: 1em; background: #8B7355; color: white; border: none; border-radius: 8px; cursor: pointer;">🖨️ Drucken</button>
        <button onclick="window.close()" style="padding: 15px 30px; font-size: 1em; background: #ccc; color: #333; border: none; border-radius: 8px; cursor: pointer; margin-left: 10px;">Schließen</button>
    </div>
</body>
</html>`;
            
            printWindow.document.write(html);
            printWindow.document.close();
        },

        calculateTotalDistance() {
            // Simple estimation: 5km average between stops
            return this.selectedDayOrders.length > 0 ? this.selectedDayOrders.length * 5 : 0;
        },

        calculateTotalDriveTime() {
            // Simple estimation: 15 minutes per stop
            const minutes = this.selectedDayOrders.length * 15;
            const hours = Math.floor(minutes / 60);
            const mins = minutes % 60;
            return hours > 0 ? `${hours}h ${mins}min` : `${mins}min`;
        },

        earliestDeliveryTime() {
            if (this.selectedDayOrders.length === 0) return '-';
            const times = this.selectedDayOrders.map(o => o.deliveryTime).filter(t => t).sort();
            return times.length > 0 ? times[0] : 'ganztägig';
        },

        getGoogleMapsLink(address) {
            return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
        },

        callCustomer(order) {
            if (order.customerPhone) {
                window.location.href = `tel:${order.customerPhone}`;
            }
        },

        // ===== Berichte: Helfer (Port aus der nativen App) =====
        toRMFactor(unit) {
            const map = { 'FM': 1.42, 'RM': 1, 'SRM': 1 / 1.42 };
            return map[unit] || null;
        },

        mengeInRM(menge, unit) {
            const f = this.toRMFactor(unit);
            return f ? (parseFloat(menge) || 0) * f : 0;
        },

        rmInUnit(wertRM, unit) {
            const f = this.toRMFactor(unit);
            return f ? wertRM / f : 0;
        },

        formatMenge(wert) {
            const gerundet = Math.round(wert * 100) / 100;
            return gerundet.toLocaleString('de-DE', { maximumFractionDigits: 2 });
        }
    }
}).mount('#app');
