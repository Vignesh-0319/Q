import { findNearby, distanceLabel, suggestBusinessAddress } from './locations.mjs';

const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[ch]);
const money = paise => new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'}).format(paise / 100);
const timestamp = value => new Date(value).toLocaleString(undefined, {dateStyle:'medium', timeStyle:'short'});
const button = (label, value='') => '<button class="button" '+value+'>'+label+'</button>';
const field = (label, name, type='text', attrs='required') =>
  '<label>'+label+'<input name="'+name+'" type="'+type+'" '+attrs+'></label>';

export async function api(path, data, form=false) {
  const options = {
    credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},
    signal:AbortSignal.timeout(12000)
  };
  if (data !== undefined) {
    const csrf = await api('/csrf');
    options.method = 'POST';
    options.headers[csrf.headerName] = csrf.token;
    options.headers['Content-Type'] = form ? 'application/x-www-form-urlencoded' : 'application/json';
    options.body = form ? new URLSearchParams(data) : JSON.stringify(data);
  }
  const response = await fetch('/api'+path, options);
  if (!response.ok) {
    const error = new Error(response.status === 401 ? (path === '/login' ? 'Incorrect email or password. Please try again.' :
      'Please sign in with your email and password.') :
      response.status === 409 ? (path === '/bookings' ? 'The slot or late-arrival policy changed. Review the updated details and try again.' :
      path === '/accounts' ? 'This account could not be created. Try signing in.' :
      path.endsWith('/slots') ? 'This time overlaps another slot.' :
      path.endsWith('/cancel') ? 'This appointment can no longer be cancelled.' :
      path.endsWith('/no-show') ? 'No-show is available after the grace period and only before check-in.' :
      path.endsWith('/call-next') ? 'No one is waiting, or this service already has an active appointment.' :
      'This appointment has changed. Check its current status.') :
      response.status === 400 ? 'Please check the details you entered.' : 'The request could not be completed. Try again.');
    error.status = response.status;
    throw error;
  }
  const raw = await response.text();
  if (!raw) return null;
  if (!response.headers.get('content-type')?.includes('json')) throw Error('The booking server is unavailable.');
  return JSON.parse(raw);
}

const bookingLabels = {
  confirmed:'Confirmed', waiting:'Checked in', called:'Called',
  in_service:'In service', completed:'Completed', cancelled:'Cancelled', no_show:'No-show'
};
const staffActions = {
  confirmed:['check-in','Check in'], called:['start','Start service'], in_service:['complete','Complete appointment']
};

function bookings(rows, staff = false) {
  if (!rows.length) return '<p>No appointments yet.</p>';
  return rows.map(row => {
    const state = row.state || 'confirmed';
    const action = staff ? staffActions[state] :
      state === 'confirmed' && Date.parse(row.starts_at) > Date.now() ? ['cancel','Cancel appointment'] : null;
    const control = action ? button(action[1], 'type="button" data-booking="' + escape(row.id) + '" data-transition="' + action[0] + '"') : '';
    const noShow = staff && row.can_mark_no_show ?
      button('Mark as no-show', 'type="button" data-booking="' + escape(row.id) + '" data-transition="no-show"') : '';
    const deadline = state === 'confirmed' && row.grace_deadline ?
      '<p>Grace period ends at '+escape(timestamp(row.grace_deadline))+'</p>' : '';
    const calledNotice = !staff && state === 'called' ?
      '<p class="queue-called">It’s your turn. Head to the service desk.</p>' : '';
    return '<article class="entry"><div><h3>'+escape(row.name)+'</h3><p>'+
      escape(row.business_name)+' · '+escape(timestamp(row.starts_at))+' · '+money(row.price_paise)+'</p>'+
      (row.customer_email ? '<p>'+escape(row.customer_email)+'</p>' : '')+calledNotice+deadline+
      '</div><div class="booking-state"><span class="pill">'+escape(bookingLabels[state] || state)+'</span>'+control+noShow+'</div></article>';
  }).join('');
}

function queueControls(services, rows) {
  const controls = services.filter(service => rows.some(row => row.service_id === service.id && row.state === 'waiting'))
    .map(service => {
      const occupied = rows.some(row => row.service_id === service.id && ['called','in_service'].includes(row.state));
      return button('Call next · '+escape(service.name), 'type="button" data-service="'+escape(service.id)+'"'+(occupied?' disabled':''));
    });
  return controls.length ? '<div class="actions">'+controls.join('')+'</div>' : '';
}

const categories = {
  restaurant:'Restaurant', healthcare:'Healthcare', salon_wellness:'Salon & Wellness',
  repair_services:'Repair & Services', other:'Other'
};

function option(value, label, selected) {
  return '<option value="'+escape(value)+'"'+(value===selected?' selected':'')+'>'+escape(label)+'</option>';
}

function currentLocation({maximumAge = 30000} = {}) {
  return new Promise((resolve,reject)=>{
    if (!navigator.geolocation) return reject(new Error('Location is unavailable in this browser.'));
    navigator.geolocation.getCurrentPosition(
      ({coords})=>resolve({latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy}),
      ({code})=>reject(new Error(code===1 ? 'Location access was denied.' :
        'Couldn’t get your location. Try again.')),
      {enableHighAccuracy:true,maximumAge,timeout:10000}
    );
  });
}

function locationMapLink(latitude, longitude) {
  const url = 'https://www.openstreetmap.org/?mlat='+encodeURIComponent(latitude)+
    '&mlon='+encodeURIComponent(longitude)+'#map=18/'+encodeURIComponent(latitude)+'/'+encodeURIComponent(longitude);
  return '<a href="'+escape(url)+'" target="_blank" rel="noopener noreferrer">View captured location on map ↗</a>';
}

function businessLocationControls(profile) {
  const pinned=profile?.latitude != null && profile?.longitude != null;
  return '<div class="location-settings"><h4>Business location pin</h4>'+
    '<p class="caption">Use this while at the business. Q sends your pin to OpenStreetMap’s Overpass service to check city boundaries and to Photon to look up nearby streets. The pin becomes public when you publish a service.</p>'+
    button('Use my current location','type="button" data-action="pin-business"')+
    button('Remove pin','type="button" data-action="remove-pin"'+(pinned?'':' hidden'))+
    '<p data-business-pin-status role="status">'+(pinned?'Location pin saved.':'')+'</p>'+
    '<p data-pin-map'+(pinned?'':' hidden')+'>'+(pinned?locationMapLink(profile.latitude,profile.longitude):'')+'</p>'+
    button('','type="button" data-action="use-suggested-city" hidden')+
    '<p class="caption" data-address-source hidden>Address data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a></p>'+
    '<input type="hidden" name="latitude" value="'+escape(profile?.latitude)+'">'+
    '<input type="hidden" name="longitude" value="'+escape(profile?.longitude)+'">'+
    '<input type="hidden" name="removeLocation" value="false"></div>';
}

function profileForm(profile) {
  return '<form data-form="profile" data-profile-id="'+escape(profile?.id)+'"><h3>'+
    (profile?'Business profile':'Set up your business')+'</h3>'+
    '<p class="caption">Customers will see these details when you publish a service.</p>'+
    field('Business name','name','text','required maxlength="120" value="'+escape(profile?.name)+'"')+
    '<label>Category<select name="category" required>'+option('','Choose a category',profile?.category || '')+
    Object.entries(categories).map(([value,label])=>option(value,label,profile?.category)).join('')+'</select></label>'+
    '<div class="form-row address-row">'+field('Street address','address','text','required maxlength="300" autocomplete="street-address" value="'+escape(profile?.address)+'"')+
    field('City','city','text','required maxlength="100" autocomplete="address-level2" value="'+escape(profile?.city)+'"')+'</div>'+
    businessLocationControls(profile)+
    '<label>About the business<textarea name="description" required maxlength="1000" rows="4">'+escape(profile?.description)+'</textarea></label>'+
    field('Public business phone (optional)','phone','tel','maxlength="30" autocomplete="tel" value="'+escape(profile?.phone)+'"')+
    button(profile?'Save profile':'Save and continue')+'</form>';
}

function serviceManagement(services, business) {
  const list=services.map(s=>'<article class="entry"><div><h4>'+escape(s.name)+'</h4><p>'+
    money(s.price_paise)+' · '+escape(s.duration_minutes)+' min</p><p>'+escape(s.payment_terms)+'</p></div>'+
    '<form data-form="late-policy" data-service-id="'+escape(s.id)+'">'+
    field('Grace period (minutes)','graceMinutes','number','required min="0" max="120" step="1" value="'+escape(s.grace_minutes)+'"')+
    button('Save policy')+'</form></article>').join('');
  return '<section><h3>My Services</h3>'+(list || '<p>No services published for this business yet.</p>')+'</section>'+
    '<form data-form="service"><h3>Publish a service</h3><input type="hidden" name="businessId" value="'+escape(business.id)+'">'+
    field('Service name','name','text','required maxlength="120"')+
    '<div class="form-row">'+field('Price in rupees','price','number','required min="0" max="10000000" step="0.01"')+
    field('Duration in minutes','durationMinutes','number','required min="1" max="1440"')+'</div>'+
    field('Payment terms','paymentTerms','text','required maxlength="500"')+
    field('Late-arrival grace period (minutes)','graceMinutes','number','required min="0" max="120" step="1" value="10"')+
    field('Customer instructions (optional)','instructions','text','maxlength="2000"')+button('Publish service')+'</form>'+
    (services.length?'<form data-form="slot"><h3>Add an appointment time</h3><div class="form-row"><label>Your service<select name="serviceId">'+
    services.map(s=>option(s.id,s.name)).join('')+'</select></label>'+
    field('Starts at (your local time)','startsAt','datetime-local')+'</div>'+button('Publish slot')+'</form>':'');
}

function todayRows(rows) {
  const start=new Date();
  start.setHours(0,0,0,0);
  const end=new Date(start);
  end.setDate(end.getDate()+1);
  const isToday=value=>value && Date.parse(value)>=start && Date.parse(value)<end;
  return rows.filter(row=>isToday(row.starts_at) || isToday(row.checked_in_at) ||
    ['waiting','called','in_service'].includes(row.state));
}

export function mountWorkspace(card, route, onSessionExpired, {staffView='services',businessSelection={id:''}} = {}) {
  const heading = card.querySelector('h2');
  card.querySelector('.caption')?.remove();
  const notice=document.createElement('p'), body=document.createElement('div');
  notice.setAttribute('role','status');
  card.append(notice,body);
  let serviceId='', generation=0, busy=false;
  let category='', businessId='', creatingBusiness=false;
  let customerLocation=null;
  let syncTimer, queueRequest=0;
  const syncEvents=new AbortController();
  const queuePath=route==='staff' ? '/business/bookings' : '/bookings/mine';
  let staffServices=[], lastQueueMarkup;

  function renderQueue(rows) {
    const queue=body.querySelector('[data-queue]');
    if(!queue) return;
    const staff=route==='staff';
    const visibleRows=staff ? rows.filter(row=>staffServices.some(service=>service.id===row.service_id)) : rows;
    const queueMarkup=(staff ? queueControls(staffServices,visibleRows) : '')+bookings(staff ? todayRows(visibleRows) : visibleRows,staff);
    if(lastQueueMarkup===queueMarkup) return;
    lastQueueMarkup=queueMarkup;
    const focused=document.activeElement;
    const restore=queue.contains(focused);
    queue.innerHTML=queueMarkup;
    if(restore){
      const replacement=[...queue.querySelectorAll('button:not(:disabled)')].find(control=>
        control.dataset.booking===focused.dataset.booking &&
        control.dataset.service===focused.dataset.service);
      (replacement || queue).focus({preventScroll:true});
    }
  }

  async function syncQueue() {
    if(document.hidden || busy || queueRequest || !card.isConnected || !body.querySelector('[data-queue]')) return;
    const revision=generation;
    queueRequest=revision;
    try {
      const rows=await api(queuePath);
      if(revision!==generation || busy || !card.isConnected) return;
      renderQueue(rows);
      body.querySelector('[data-sync]').textContent='';
    } catch(error) {
      if(revision!==generation || busy || !card.isConnected) return;
      if(error.status===401) return onSessionExpired();
      body.querySelector('[data-sync]').textContent='Couldn’t check for updates. Retrying automatically.';
    } finally {
      queueRequest=0;
    }
  }

  const queueSection='<p class="queue-sync" data-sync role="status"></p><div data-queue tabindex="-1" aria-live="polite"></div>';


  async function refresh(message='') {
    const revision=++generation;
    notice.textContent=message || 'Loading…';
    try {
      let content='';
      let queueRows;
      if(route==='book'){
        const services=await api('/services');
        if(revision!==generation || !card.isConnected) return;
        const matches=services.filter(s=>!category || s.category===category);
        const locations=Object.fromEntries(matches.filter(s=>Number.isFinite(s.latitude)&&Number.isFinite(s.longitude))
          .map(s=>[s.business_id,{lat:s.latitude,lng:s.longitude}]));
        const distances=new Map(customerLocation ?
          findNearby(locations,customerLocation.latitude,customerLocation.longitude,Infinity).map(({id,km})=>[id,km]) : []);
        const businesses=[...new Map(matches.map(s=>[s.business_id,s.business_name]))]
          .sort(([left],[right])=>(distances.get(left) ?? Infinity)-(distances.get(right) ?? Infinity));
        const selected=businesses.find(([id])=>id===businessId) || businesses[0];
        const listings=selected ? matches.filter(s=>s.business_id===selected[0]) : [];
        const service=listings.find(item=>item.id===serviceId) || listings[0];
        content='<div class="location-settings">'+
          button('Use my current location','type="button" data-action="nearby"')+
          (customerLocation ? button('Clear my location','type="button" data-action="clear-nearby"') : '')+
          '<p class="caption">'+(customerLocation ?
            (distances.size?'Businesses with pins are sorted by straight-line distance.':'No listed businesses in this category have a location pin yet.') :
            'See which businesses are nearest. Your location stays in this browser.')+'</p>'+
          '<p data-location-status role="status"></p></div><div class="form-row"><label>Category<select data-category>'+option('','All categories',category)+
          Object.entries(categories).map(([value,label])=>option(value,label,category)).join('')+'</select></label>';
        if(service){
          businessId=service.business_id;
          serviceId=service.id;
          const slots=await api('/services/'+encodeURIComponent(service.id)+'/slots');
          const bookingGrace=service.grace_minutes;
          content+='<label>Business<select data-business>'+businesses.map(([id,name])=>option(id,distances.has(id)?name+' · '+distanceLabel(distances.get(id)):name,businessId)).join('')+'</select></label></div>'+
            '<div class="listing-details">'+
            (service.address ? '<p>'+escape([service.address,service.city].filter(Boolean).join(', '))+'</p>' : '')+
            (service.description ? '<p>'+escape(service.description)+'</p>' : '')+
            (service.phone ? '<p>Business phone: '+escape(service.phone)+'</p>' : '')+'</div>'+
            '<label>Service<select data-services>'+listings.map(s=>option(s.id,s.name,serviceId)).join('')+'</select></label>'+
            '<p>'+money(service.price_paise)+' · '+escape(service.duration_minutes)+' min · '+escape(service.payment_terms)+'</p>'+
            (service.instructions?'<p>'+escape(service.instructions)+'</p>':'')+
            '<p>Late arrival: After '+escape(bookingGrace)+' minutes, the business may mark this appointment as a no-show.</p>'+
            (slots.length?'<form data-form="book"><input type="hidden" name="graceMinutes" value="'+escape(bookingGrace)+'">'+
              '<label>Available times (your local time)<select name="slotId">'+slots.map(s=>option(s.id,timestamp(s.starts_at))).join('')+'</select></label>'+
              button('Confirm appointment')+'</form>':'<p>No available times for this service.</p>');
        } else content+='</div><p>'+(category?'No services in this category yet.':'No services have been published yet.')+'</p>';
      } else if(route==='appointments'){
        queueRows=await api(queuePath);
        content=button('Refresh status','type="button" data-action="sync"')+queueSection;
      } else if(route==='staff'){
        const profiles=await api('/business/profiles');
        if(revision!==generation || !card.isConnected) return;
        const profile=profiles.find(p=>p.id===businessSelection.id) || profiles[0];
        if(!profile || creatingBusiness){
          content=profileForm(null)+(profile ? button('Back to business workspace','type="button" data-action="close-business"') : '');
        }else{
          businessSelection.id=profile.id;
          content='<div class="business-selector"><label>Your business<select data-staff-business>'+
            profiles.map(p=>option(p.id,p.name,profile.id)).join('')+'</select></label></div>'+
            '<p class="muted">'+escape(categories[profile.category])+
            (profile.address?' · '+escape([profile.address,profile.city].filter(Boolean).join(', ')):' · Add your address in Profile')+'</p>'+
            (staffView==='services' ? '' : '<div><a class="button secondary" href="#staff">My Services</a></div>');
          if(staffView==='profile') content+=profileForm(profile);
          else {
            const services=await api('/business/services');
            if(revision!==generation || !card.isConnected) return;
            staffServices=services.filter(service=>service.business_id===profile.id);
            if(staffView==='services') content+=serviceManagement(staffServices,profile);
            else{
              queueRows=await api(queuePath);
              content+='<section><p class="caption">Times are shown in your local time.</p>'+queueSection+'</section>';
            }
          }
          content+='<div class="business-workspace-end">'+button('Add another business','type="button" data-action="add-business"')+'</div>';
        }
      }
      if(revision!==generation || !card.isConnected) return;
      body.innerHTML=content;
      lastQueueMarkup=undefined;
      if(queueRows) renderQueue(queueRows);
      notice.textContent=message;
    } catch(error){
      if(revision!==generation || !card.isConnected) return;
      if(error.status===401) return onSessionExpired();
      notice.textContent=error.message;
      body.innerHTML=button('Retry','data-action="refresh"');
    }
  }

  card.addEventListener('change',event=>{
    const target=event.target;
    if(busy) return;
    if(target.matches('[data-services]')) serviceId=target.value;
    else if(target.matches('[data-category]')) {category=target.value;businessId='';serviceId='';}
    else if(target.matches('[data-business]')) {businessId=target.value;serviceId='';}
    else if(target.matches('[data-staff-business]')) businessSelection.id=target.value;
    else return;
    refresh();
  });
  card.addEventListener('click',async event=>{
    const control=event.target.closest('button');
    if(!control || busy) return;
    if(control.dataset.action==='nearby' || control.dataset.action==='clear-nearby'){
      if(control.dataset.action==='clear-nearby') customerLocation=null;
      else{
        const status=body.querySelector('[data-location-status]');
        control.disabled=true;
        status.textContent='Finding your location…';
        try{
          const point=await currentLocation();
          if(!card.isConnected) return;
          customerLocation=point;
        }catch(error){
          if(status.isConnected) status.textContent=error.message;
          return;
        }finally{control.disabled=false;}
      }
      businessId='';serviceId='';
      return refresh();
    }
    if(control.dataset.action==='use-suggested-city'){
      const form=control.closest('form');
      const city=form.elements.city;
      city.value=control.dataset.city.slice(0,city.maxLength);
      control.hidden=true;
      city.focus();
      form.querySelector('[data-business-pin-status]').textContent='Suggested city selected. Check the city and complete your street address before saving.';
      return;
    }
    if(control.dataset.action==='pin-business' || control.dataset.action==='remove-pin'){
      const form=control.closest('form');
      const {latitude,longitude,removeLocation,address,city}=form.elements;
      const status=form.querySelector('[data-business-pin-status]');
      const remove=form.querySelector('[data-action="remove-pin"]');
      const map=form.querySelector('[data-pin-map]');
      const suggestedCity=form.querySelector('[data-action="use-suggested-city"]');
      suggestedCity.hidden=true;
      delete suggestedCity.dataset.city;
      if(control===remove){
        latitude.value='';longitude.value='';removeLocation.value='true';
        remove.hidden=true;
        map.hidden=true;map.textContent='';
        form.querySelector('[data-address-source]').hidden=true;
        status.textContent='Pin removed. Save the profile to apply this change.';
      }else{
        control.disabled=true;
        remove.disabled=true;
        status.textContent='Finding your location…';
        try{
          const point=await currentLocation({maximumAge:0});
          if(!form.isConnected) return;
          latitude.value=point.latitude.toFixed(5);longitude.value=point.longitude.toFixed(5);
          removeLocation.value='false';remove.hidden=false;
          map.innerHTML=locationMapLink(latitude.value,longitude.value);
          map.hidden=false;
          const accuracy=Number.isFinite(point.accuracy) ? ' (within about '+Math.ceil(point.accuracy)+' m)' : '';
          const captured='Pin captured'+accuracy+'. ';
          if(point.accuracy>300){
            status.textContent=captured+'This reading is too broad to suggest a street. Try again at the business or enter the address manually.';
            return;
          }
          status.textContent=captured+'Looking up the street and city…';
          const suggestion=await suggestBusinessAddress({
            latitude:latitude.value, longitude:longitude.value, accuracy:point.accuracy,
          }).catch(()=>null);
          if(!form.isConnected || busy) return;
          if(!suggestion){
            status.textContent=captured+'The address service is unavailable. Try again or enter the address manually.';
            return;
          }
          let filled=false;
          for(const field of [address,city]){
            const value=suggestion[field.name];
            if(field===city && suggestion.nearbyCity) continue;
            if(!field.value.trim() && value){
              field.value=value.slice(0,field.maxLength);
              filled=true;
            }
          }
          const nearbyHint=suggestion.nearbyCity && !city.value.trim()
            ? 'Nearby map match: '+suggestion.city+'. Select it below if correct, or enter your city. ' : '';
          if(nearbyHint){
            suggestedCity.dataset.city=suggestion.city;
            suggestedCity.textContent='Use '+suggestion.city+' as city';
            suggestedCity.hidden=false;
          }
          if(filled || nearbyHint) form.querySelector('[data-address-source]').hidden=false;
          const guidance=address.value.trim() && city.value.trim()
            ? 'Check the street and add your building or shop number before saving.'
            : 'The map could not provide a complete address here. Add the missing details before saving.';
          status.textContent=captured+nearbyHint+guidance;
        }catch(error){
          if(form.isConnected) status.textContent=error.message;
        }finally{
          control.disabled=false;
          remove.disabled=false;
        }
      }
      return;
    }
    if(control.dataset.action==='add-business' || control.dataset.action==='close-business'){
      creatingBusiness=control.dataset.action==='add-business';
      return refresh();
    }
    if(control.dataset.action==='refresh') return refresh();
    if(control.dataset.action==='sync') return syncQueue();
    const {booking, transition, service}=control.dataset;
    if(!booking && !service) return;
    if(transition==='cancel' && !window.confirm('Cancel this appointment and release its time slot?')) return;
    if(transition==='no-show' && !window.confirm('Mark this appointment as a no-show?')) return;
    const path=service ? '/business/services/'+encodeURIComponent(service)+'/call-next' :
      (transition==='cancel'?'/bookings/':'/business/bookings/')+encodeURIComponent(booking)+'/'+transition;
    const messages={'check-in':'Customer checked in.',start:'Service started.',complete:'Appointment completed.',cancel:'Appointment cancelled.','no-show':'Appointment marked as no-show.'};
    busy=true;
    control.disabled=true;
    try{
      await api(path,{});
      await refresh(service?'Next customer called.':messages[transition]);
    }catch(error){
      if(!card.isConnected) return;
      if(error.status===401) onSessionExpired();
      else if(error.status===409) await refresh(error.message);
      else notice.textContent=error.message;
    }finally{
      busy=false;
      if(control.isConnected) control.disabled=false;
    }
  });
  card.addEventListener('submit',async event=>{
    event.preventDefault();
    if(busy)return;
    busy=true;
    const form=event.target, data=Object.fromEntries(new FormData(form)), kind=form.dataset.form;
    form.querySelector('button[type="submit"],button:not([type])')?.setAttribute('disabled','');
    try{
      let message='';
      if(kind==='profile'){
        const id=form.dataset.profileId;
        const {latitude,longitude,removeLocation,...details}=data;
        const locationDetails=latitude && longitude ? {latitude:Number(latitude),longitude:Number(longitude)} :
          {removeLocation:removeLocation==='true'};
        const profile=await api('/business/profiles'+(id?'/'+encodeURIComponent(id):''),{...details,...locationDetails});
        if(!id){
          businessSelection.id=profile.id;
          creatingBusiness=false;
          if(staffView!=='services'){
            location.hash='staff';
            return;
          }
        }
        message=id?'Business profile saved.':'Business created. Add your first service.';
      }else if(kind==='service'){
        const {price,...service}=data;
        await api('/services',{...service,pricePaise:Math.round(Number(price)*100),durationMinutes:Number(service.durationMinutes),graceMinutes:Number(service.graceMinutes)});
        message='Service published.';
      }else if(kind==='late-policy'){
        await api('/business/services/'+encodeURIComponent(form.dataset.serviceId)+'/late-policy',{graceMinutes:Number(data.graceMinutes)});
        message='Policy saved for new bookings.';
      }else if(kind==='slot'){
        await api('/services/'+encodeURIComponent(data.serviceId)+'/slots',{startsAt:new Date(data.startsAt).toISOString()});
        message='Slot published.';
      }else if(kind==='book'){
        await api('/bookings',{slotId:data.slotId,graceMinutes:Number(data.graceMinutes)});
        location.hash='appointments';
        return;
      }
      await refresh(message);
    }catch(error){
      if(error.status===401 && card.isConnected) onSessionExpired();
      else if(kind==='book'&&error.status===409)await refresh(error.message);
      else notice.textContent=error.message;
    }finally{busy=false;form.querySelector('button[disabled]')?.removeAttribute('disabled');}
  });
  body.className='booking-workspace';
  heading.after(notice);
  refresh();
  if(route==='staff' || route==='appointments'){
    syncTimer=window.setInterval(syncQueue,5000);
    document.addEventListener('visibilitychange',syncQueue,{signal:syncEvents.signal});
  }
  return () => {
    window.clearInterval(syncTimer);
    syncEvents.abort();
  };
}
