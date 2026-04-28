const MOCK_ORDERS = [
    { id: 11, address: "Иркутск, ул. Ленина, 5", weight: 150, volume: 0.5, coords: [52.289588, 104.280606] },
    { id: 12, address: "Иркутск, ул. Гоголя, 15", weight: 50, volume: 0.1, coords: [52.278911, 104.269931] },
    { id: 13, address: "Иркутск, мкр. Университетский, 4", weight: 800, volume: 2.1, coords: [52.253685, 104.262529] },
    { id: 14, address: "Иркутск, ул. Байкальская, 200", weight: 120, volume: 0.4, coords: [52.254130, 104.338780] },
    { id: 15, address: "Иркутск, ул. Советская, 109", weight: 300, volume: 1.0, coords: [52.284000, 104.331000] },
    { id: 16, address: "Иркутск, ул. 3 Июля, 17", weight: 1500, volume: 4.5, coords: [52.296000, 104.281000] },
];

const OWN_VEHICLE = {
    name: 'ГАЗ-3302 "Байкал"',
    capacity_weight: 1500, 
    capacity_volume: 4.0,  
    cost_per_km: 15.0,     
    fixed_cost: 500.0      
};

const EXTERNAL_TARIFF = {
    name: 'ИП Волков (Наемный)',
    cost_per_kg: 2.5,  
    cost_per_m3: 600.0, 
    min_cost: 1000.0   
};

const DEPOT_COORDS = [52.287, 104.281]; 
const DEMO_DISTANCE_FACTOR = 30.0; 

let myMap;
let currentOrders = [];

function login() {
    const loginInput = document.getElementById('login-input').value;
    const passwordInput = document.getElementById('password-input').value;
    const errorMsg = document.getElementById('error-message');

    if (loginInput === 'admin' && passwordInput === '123') {
        localStorage.setItem('tms_auth', 'authenticated');
        localStorage.setItem('tms_user', 'Администратор');
        document.getElementById('login-modal').style.display = 'none';
        window.location.reload(); 
    } else {
        errorMsg.innerText = "Неверный логин или пароль.";
        errorMsg.style.display = 'block';
    }
}

function logout() {
    localStorage.removeItem('tms_auth');
    localStorage.removeItem('tms_user');
    localStorage.removeItem('tms_trips'); 
    window.location.reload(); 
}

function checkAuth() {
    const isAuthenticated = localStorage.getItem('tms_auth');
    const userName = localStorage.getItem('tms_user');
    const loginBtn = document.querySelector('.btn-login');
    const userNameSpan = document.getElementById('user-name');
    
    if (isAuthenticated) {
        if(userNameSpan) userNameSpan.innerText = userName;
        if(loginBtn) {
            loginBtn.innerText = 'Выход';
            loginBtn.onclick = toggleModal; 
        }
    } else {
        if(userNameSpan) userNameSpan.innerText = 'Гость';
        if(loginBtn) {
            loginBtn.innerText = 'Вход';
            loginBtn.onclick = toggleModal; 
        }
    }
}

function toggleModal() {
    const modal = document.getElementById('login-modal');
    if (!modal) return;
    
    if (localStorage.getItem('tms_auth')) {
        logout(); 
    } else {
        modal.style.display = modal.style.display === 'flex' ? 'none' : 'flex';
        const errorMsg = document.getElementById('error-message');
        if(errorMsg) errorMsg.style.display = 'none';
    }
}

async function fetchOrdersFromBackend() {
    return new Promise(resolve => {
        setTimeout(() => {
            currentOrders = MOCK_ORDERS.map(o => ({...o})); 
            resolve(currentOrders);
        }, 800);
    });
}

function renderOrdersList() {
    const container = document.getElementById('orders-list');
    const countBadge = document.getElementById('orders-count');
    if (!container || !countBadge) return;

    container.innerHTML = '';
    countBadge.innerText = currentOrders.length;

    currentOrders.forEach(order => {
        const card = document.createElement('div');
        card.className = 'card';
        card.innerHTML = `
            <div class="card-title">Заказ №${order.id}</div>
            <div class="card-info"><span>📍 ${order.address}</span></div>
            <div class="card-info" style="margin-top:5px;">
                <span>📦 ${order.weight} кг</span>
                <span>💧 ${order.volume} м³</span>
            </div>
        `;
        card.onclick = () => myMap.setCenter(order.coords, 14, { duration: 300 });
        container.appendChild(card);
    });
}

function showOrdersOnMap(orders, isTrip = false) {
    if (!myMap) return;
    myMap.geoObjects.removeAll();

    orders.forEach(order => {
        const placemark = new ymaps.Placemark(order.coords, {
            balloonContent: `Заказ №${order.id}<br>${order.address}`
        }, {
            preset: isTrip ? 'islands#darkGreenCircleDotIcon' : 'islands#blueCircleDotIcon'
        });
        myMap.geoObjects.add(placemark);
    });
}

function calculateRoutesLogic(orders) {
    const sortedOrders = orders.sort((a, b) => b.weight - a.weight);
    let trips = [];
    let remainingOrders = sortedOrders.map(o => ({...o})); 
    let tripIndex = 101;

    while (remainingOrders.length > 0) {
        let trip = { id: tripIndex++, orders: [], weightTotal: 0, volumeTotal: 0, type: '', ownCost: 0, externalCost: 0, finalCost: 0, economy: 0 };

        const initialOrder = remainingOrders.shift();
        trip.orders.push(initialOrder);
        trip.weightTotal += initialOrder.weight;
        trip.volumeTotal += initialOrder.volume;

        for (let i = 0; i < remainingOrders.length; i++) {
            const po = remainingOrders[i]; 
            if (trip.weightTotal + po.weight <= OWN_VEHICLE.capacity_weight && 
                trip.volumeTotal + po.volume <= OWN_VEHICLE.capacity_volume) {
                
                trip.orders.push(po);
                trip.weightTotal += po.weight;
                trip.volumeTotal += po.volume;
                remainingOrders.splice(i, 1); 
                i--; 
            }
        }

        const totalDistance = DEMO_DISTANCE_FACTOR * trip.orders.length; 

        trip.ownCost = parseFloat((OWN_VEHICLE.fixed_cost + OWN_VEHICLE.cost_per_km * totalDistance).toFixed(2));

        trip.externalCost = parseFloat(
            Math.max(EXTERNAL_TARIFF.min_cost, 
                     trip.weightTotal * EXTERNAL_TARIFF.cost_per_kg + 
                     trip.volumeTotal * EXTERNAL_TARIFF.cost_per_m3
            ).toFixed(2)
        );

        if (trip.ownCost <= trip.externalCost) {
            trip.type = 'OWN'; 
            trip.finalCost = trip.ownCost;
        } else {
            trip.type = 'EXTERNAL'; 
            trip.finalCost = trip.externalCost;
        }
        
        trip.economy = Math.abs(trip.ownCost - trip.externalCost);
        trips.push(trip);
    }
    return trips;
}

function calculateRoutes() {
    if (!localStorage.getItem('tms_auth')) {
        alert("Пожалуйста, войдите в систему, чтобы запустить расчет.");
        toggleModal();
        return;
    }

    const resultsContainer = document.getElementById('trips-list');
    resultsContainer.innerHTML = '<div class="placeholder-text">Mock-Backend: Вычисляем оптимальные маршруты (1.5 сек)...</div>';

    setTimeout(() => {
        try {
            const trips = calculateRoutesLogic(currentOrders);

            localStorage.setItem('tms_trips', JSON.stringify(trips)); 
            
            renderTrips(trips);
            drawRoutesOnMap(trips);

            const totalEconomy = trips.reduce((sum, t) => sum + t.economy, 0);
            alert(`Маршруты построены успешно! Обнаружена общая экономия: ${totalEconomy.toLocaleString(undefined, { minimumFractionDigits: 2 })} ₽`);
        } catch (e) {
             resultsContainer.innerHTML = `<div class="placeholder-text" style="color:red;">Ошибка расчета: ${e.message}</div>`;
        }
        
    }, 1500);
}

function renderTrips(trips) {
    const resultsContainer = document.getElementById('trips-list');
    resultsContainer.innerHTML = '';
    
    trips.forEach(trip => {
        const isOwn = trip.type === 'OWN';
        const card = document.createElement('div');
        card.className = `trip-card ${isOwn ? 'trip-own' : 'trip-external'}`;
        
        card.innerHTML = `
            <div class="card-title">Рейс №${trip.id} (${isOwn ? 'Собственный' : 'Наемный'})</div>
            <div class="card-info">
                🚚 ${isOwn ? OWN_VEHICLE.name : EXTERNAL_TARIFF.name} | 
                📦 ${trip.weightTotal.toFixed(0)} кг / ${trip.volumeTotal.toFixed(1)} м³
            </div>
            <div class="card-info">📍 Заявок: ${trip.orders.length}</div>
            <span class="cost-tag">${trip.finalCost.toLocaleString(undefined, { minimumFractionDigits: 2 })} ₽</span>
            <div class="comparison">
                Стоимость своего: <b>${trip.ownCost.toLocaleString()} ₽</b><br>
                Внешний перевозчик: ${trip.externalCost.toLocaleString()} ₽<br>
                <span style="color:${trip.economy > 0 ? 'green' : 'red'}; font-weight: 600;">
                    Выбрано: ${isOwn ? 'Свой' : 'Наемный'} (Экономия: ${trip.economy.toLocaleString()} ₽)
                </span>
            </div>
        `;
        resultsContainer.appendChild(card);
    });
}

function drawRoutesOnMap(trips) {
    if (!myMap) return;
    myMap.geoObjects.removeAll();

    myMap.geoObjects.add(new ymaps.Placemark(DEPOT_COORDS, { hintContent: "Склад (База)" }, { preset: 'islands#redStretchyIcon' }));

    trips.forEach(trip => {
        const routeCoords = [DEPOT_COORDS].concat(trip.orders.map(o => o.coords));

        trip.orders.forEach(order => {
             const placemark = new ymaps.Placemark(order.coords, {
                hintContent: `Заказ №${order.id} | Рейс ${trip.id}`
            }, {
                preset: trip.type === 'OWN' ? 'islands#darkGreenCircleDotIcon' : 'islands#yellowCircleDotIcon'
            });
            myMap.geoObjects.add(placemark);
        });

        const routeLine = new ymaps.Polyline(routeCoords, {
            balloonContent: `Рейс №${trip.id} (${trip.finalCost.toLocaleString()} ₽)`
        }, {
            strokeColor: trip.type === 'OWN' ? "#0066cc" : "#ffc107",
            strokeWidth: 4,
            strokeOpacity: 0.8,
            strokeStyle: trip.type === 'EXTERNAL' ? 'dash' : 'solid' 
        });

        myMap.geoObjects.add(routeLine);
    });
}

function clearRoutes() {
    document.getElementById('trips-list').innerHTML = '<div class="placeholder-text">Нажмите "Рассчитать", чтобы запустить алгоритм...</div>';
    myMap.geoObjects.removeAll();
    showOrdersOnMap(currentOrders, false);
}

function loadTripsView() {
    const tripsContainer = document.getElementById('trips-view');
    if (!tripsContainer) return;

    checkAuth(); 

    const tripsDataString = localStorage.getItem('tms_trips');
    if (!tripsDataString) {
        tripsContainer.innerHTML = '<div class="placeholder-text">Рейсы еще не сформированы. Перейдите на страницу "Заявки" и запустите расчет.</div>';
        return;
    }

    const trips = JSON.parse(tripsDataString);
    tripsContainer.innerHTML = '';

    trips.forEach(trip => {
        const isOwn = trip.type === 'OWN';
        const ordersListHtml = trip.orders.map(o => `<li>Заказ №${o.id}: ${o.address} (${o.weight} кг)</li>`).join('');
        
        const card = document.createElement('div');
        card.className = `trip-card trip-full ${isOwn ? 'trip-own' : 'trip-external'}`;
        card.innerHTML = `
            <div class="card-title">Рейс №${trip.id} (${isOwn ? 'Собственный ТС' : 'Наемный Перевозчик'})</div>
            <div class="trip-details-grid">
                <div><strong>Перевозчик:</strong> ${isOwn ? OWN_VEHICLE.name : EXTERNAL_TARIFF.name}</div>
                <div><strong>Общий вес:</strong> ${trip.weightTotal.toFixed(0)} кг</div>
                <div><strong>Стоимость:</strong> <span style="font-size: 1.2em; color: var(--success-color);">${trip.finalCost.toLocaleString()} ₽</span></div>
            </div>
            <div class="order-list-dropdown"><details><summary>Показать ${trip.orders.length} точек</summary><ul>${ordersListHtml}</ul></details></div>
            <div class="trip-actions"><button class="btn-primary" onclick="alert('Утверждено!')">Утвердить рейс</button></div>
        `;
        tripsContainer.appendChild(card);
    });
}

function loadAnalytics() {
    checkAuth();

    const placeholder = document.getElementById('analytics-placeholder');
    const kpiContainer = document.getElementById('kpi-report');
    if (!kpiContainer) return;

    const tripsDataString = localStorage.getItem('tms_trips');
    if (!tripsDataString) {
        if(placeholder) placeholder.style.display = 'block';
        return;
    }

    if(placeholder) placeholder.style.display = 'none';
    const trips = JSON.parse(tripsDataString);

    let totalExternalCost = 0;
    let totalFinalCost = 0;
    let ownTripsCount = 0;
    let externalTripsCount = 0;

    trips.forEach(trip => {
        totalExternalCost += trip.externalCost; 
        totalFinalCost += trip.finalCost;     
        if (trip.type === 'OWN') ownTripsCount++;
        else externalTripsCount++;
    });

    const totalBenefit = totalExternalCost - totalFinalCost; 
    const format = (amount) => amount.toLocaleString(undefined, { minimumFractionDigits: 2 }) + ' ₽';
 
    kpiContainer.innerHTML = `
        <div class="kpi-card kpi-comparison">
            <div class="kpi-label">Общие затраты (AS-IS / Без TMS)</div>
            <div class="kpi-value kpi-as-is">${format(totalExternalCost)}</div>
        </div>
        <div class="kpi-card kpi-comparison">
            <div class="kpi-label">Общие затраты (TO-BE / С TMS)</div>
            <div class="kpi-value kpi-to-be">${format(totalFinalCost)}</div>
        </div>
        <div class="kpi-card kpi-success">
            <div class="kpi-label">Экономический эффект (Экономия)</div>
            <div class="kpi-value kpi-benefit">${format(totalBenefit)}</div>
        </div>
        <div class="kpi-card">
            <div class="kpi-label">Рейсов Собственным ТС</div>
            <div class="kpi-value kpi-own">${ownTripsCount}</div>
        </div>
        <div class="kpi-card">
            <div class="kpi-label">Рейсов Наемным ТС</div>
            <div class="kpi-value kpi-external">${externalTripsCount}</div>
        </div>
    `;
}

ymaps.ready(init);

async function init() {
    checkAuth(); 

    if (document.getElementById('map')) {
        myMap = new ymaps.Map("map", {
            center: DEPOT_COORDS, 
            zoom: 12,
            controls: ['zoomControl', 'fullscreenControl']
        });

        const orders = await fetchOrdersFromBackend();
        renderOrdersList();
        showOrdersOnMap(orders);
    }
}