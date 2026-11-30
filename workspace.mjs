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

export function mountWorkspace(card, route, onSessionExpired) {
  const heading = card.querySelector('h2');
  card.querySelector('.caption')?.remove();
  const notice=document.createElement('p'), body=document.createElement('div');
  notice.setAttribute('role','status');
  card.append(notice,body);
  let serviceId='', generation=0, busy=false;
  let bookingGrace;
  let syncTimer, queueRequest=0;
  const syncEvents=new AbortController();
  const queuePath=route==='staff' ? '/business/bookings' : '/bookings/mine';
  let staffServices=[], lastQueueMarkup;

  function renderQueue(rows) {
    const queue=body.querySelector('[data-queue]');
    if(!queue) return;
    const staff=route==='staff';
    const queueMarkup=(staff ? queueControls(staffServices,rows) : '')+bookings(rows,staff);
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
        const service=services.find(item=>item.id===serviceId) || services[0];
        if(service){
          serviceId=service.id;
          bookingGrace=service.grace_minutes;
          const slots=await api('/services/'+encodeURIComponent(service.id)+'/slots');
          content='<label>Service<select data-services>'+services.map(s=>
            '<option value="'+escape(s.id)+'" '+(s.id===service.id?'selected':'')+'>'+escape(s.business_name+' · '+s.name)+'</option>').join('')+'</select></label>'+
            '<p>'+money(service.price_paise)+' · '+escape(service.duration_minutes)+' min · '+escape(service.payment_terms)+'</p>'+
            '<p>'+escape(service.instructions)+'</p>'+
            (bookingGrace != null ? '<p>Late arrival: After '+escape(bookingGrace)+' minutes, the business may mark this appointment as a no-show.</p>' : '')+
            (slots.length?'<form data-form="book"><label>Available times (your local time)<select name="slotId">'+slots.map(s=>'<option value="'+escape(s.id)+'">'+escape(timestamp(s.starts_at))+'</option>').join('')+'</select></label>'+
              button('Confirm appointment')+'</form>':'<p>No available times for this service.</p>');
        } else content='<p>No services have been published yet.</p>';
      } else if(route==='appointments'){
        queueRows=await api(queuePath);
        content=button('Refresh status','type="button" data-action="sync"')+queueSection;
      } else if(route==='staff'){
        const [services,rows]=await Promise.all([api('/business/services'),api(queuePath)]);
        staffServices=services;
        queueRows=rows;
        content='<form data-form="service"><h3>Publish a service</h3>'+field('Business name','businessName','text','required maxlength="120"')+
          field('Service name','name','text','required maxlength="120"')+field('Price in rupees','price','number','required min="0" max="10000000" step="0.01"')+
          field('Duration in minutes','durationMinutes','number','required min="1" max="1440"')+field('Payment terms','paymentTerms','text','required maxlength="500"')+
          field('Late-arrival grace period (minutes)','graceMinutes','number','required min="0" max="120" step="1" value="10"')+
          field('Customer instructions (optional)','instructions','text','maxlength="2000"')+button('Publish service')+'</form>'+
          (services.length?'<form data-form="slot"><h3>Add an appointment time</h3><label>Your service<select name="serviceId">'+
          services.map(s=>'<option value="'+escape(s.id)+'">'+escape(s.business_name+' · '+s.name)+'</option>').join('')+'</select></label>'+
          field('Starts at (your local time)','startsAt','datetime-local')+button('Publish slot')+'</form>':'')+
          (services.length && services[0].grace_minutes != null ?
            '<section><h3>Late-arrival policies</h3>'+services.map(s=>
              '<form data-form="late-policy" data-service-id="'+escape(s.id)+'"><h4>'+escape(s.name)+'</h4>'+
              field('Grace period (minutes)','graceMinutes','number','required min="0" max="120" step="1" value="'+escape(s.grace_minutes)+'"')+
              button('Save policy')+'</form>').join('')+'</section>' : '')+
          '<section><h3>Scheduled appointments</h3>'+queueSection+'</section>';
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
    if(event.target.matches('[data-services]')) {serviceId=event.target.value;refresh();}
  });
  card.addEventListener('click',async event=>{
    const control=event.target.closest('button');
    if(!control || busy) return;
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
      if(kind==='service'){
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
        await api('/bookings',{slotId:data.slotId,graceMinutes:bookingGrace});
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
