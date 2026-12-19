
import { ROUTES, FEATURES } from '../constants.js';
import * as firebaseService from './firebaseService.js';

const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const I18N = {
    ur: { Home:'ہوم', Journeys:'سفر', Analytics:'تجزیہ', Library:'لائبریری', History:'تاریخ', 'Mock Exams':'آزمائشی امتحان', 'Personal Tutor':'ذاتی استاد', Leaderboard:'لیڈر بورڈ', Profile:'پروفائل', 'Aural Tutor':'آواز استاد', Settings:'ترتیبات', SYSTEM:'نظام', Exit:'باہر نکلیں', Operative:'طالب علم' },
    ps: { Home:'کور', Journeys:'سفرونه', Analytics:'شننه', Library:'کتابتون', History:'تاریخ', 'Mock Exams':'ازموینې', 'Personal Tutor':'شخصي ښوونکی', Leaderboard:'مخکښان', Profile:'پېژندنه', 'Aural Tutor':'غږ ښوونکی', Settings:'تنظیمات', SYSTEM:'سیستم', Exit:'وتل', Operative:'زده کوونکی' },
};
export function getLang() { return localStorage.getItem('kt-lang') || 'en'; }
function tr(text) { const d = I18N[getLang()]; return (d && d[text]) || text; }
function generateAvatarHTML(photoURL, name) {
    if (photoURL && /^https:\/\//.test(photoURL)) return `<img src="${photoURL.replace(/"/g, '%22')}" alt="Profile" class="profile-avatar-img">`;
    let hash = 0; const str = name || 'Agent';
    for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
    const hue = Math.abs(hash % 360);
    const initials = str.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
    return `<div class="profile-avatar-svg" style="background: linear-gradient(135deg, hsl(${hue}, 70%, 60%), hsl(${(hue + 40) % 360}, 70%, 40%)); width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; border-radius: 50%;"><span style="color: white; font-weight: 700;">${initials}</span></div>`;
}

function createNavLink(route, extraClass = '') {
    const isActive = window.location.pathname === route.path;
    return `
        <a href="${route.path}" class="sidebar-link ${extraClass} ${isActive ? 'active' : ''}" aria-label="${route.name}">
            <div class="link-icon-wrapper">
                <svg class="icon"><use href="/assets/icons/feather-sprite.svg#${route.icon}"/></svg>
            </div>
            <span class="text">${tr(route.name)}</span>
        </a>
    `;
}

export function renderSidebar(container) {
    if (!container) return;
    const mainLinks = ROUTES.filter(r => r.nav && !r.footer);
    const settingsLink = ROUTES.find(r => r.module === 'settings');
    const filteredMainLinks = mainLinks.filter(r => r.module !== 'aural' || FEATURES.AURAL_MODE);
    const displayName = firebaseService.getUserName();
    const avatarHTML = generateAvatarHTML(firebaseService.getUserPhoto(), displayName);

    container.innerHTML = `
        <div class="sidebar-inner">
            <div class="sidebar-profile-header">
                <div class="profile-avatar-container">${avatarHTML}</div>
                <div class="profile-info-text"><span class="profile-name">${escHtml(displayName)}</span><span class="profile-role">${tr('Operative')}</span></div>
            </div>
            <div class="sidebar-divider"></div>
            <div class="sidebar-menu-label">${tr('SYSTEM')}</div>
            <nav class="sidebar-links">
                ${filteredMainLinks.map(link => createNavLink(link)).join('')}
            </nav>
            <div class="sidebar-footer">
                <div style="display:flex;gap:4px;padding:0 12px 8px;" role="group" aria-label="Language">
                    ${[['en','EN'],['ur','اردو'],['ps','پښتو']].map(([code,label]) =>
                        `<button class="kt-lang-btn" data-lang="${code}" style="flex:1;padding:8px 2px;border-radius:8px;cursor:pointer;${getLang()===code?'font-weight:800;outline:2px solid var(--color-primary,#7c3aed);':''}">${label}</button>`).join('')}
                </div>
                ${settingsLink ? createNavLink(settingsLink, 'settings-link') : ''}
                <button id="sidebar-logout-btn" class="sidebar-link logout-link">
                    <div class="link-icon-wrapper"><svg class="icon"><use href="/assets/icons/feather-sprite.svg#power"/></svg></div>
                    <span class="text">${tr('Exit')}</span>
                </button>
            </div>
        </div>
    `;

    container.querySelectorAll('.kt-lang-btn').forEach(btn => {
        btn.onclick = () => { localStorage.setItem('kt-lang', btn.dataset.lang); renderSidebar(container); };
    });
    document.getElementById('sidebar-logout-btn').onclick = async () => {
        const { showConfirmationModal } = await import('./modalService.js');
        if (await showConfirmationModal({ title: 'Log Out', message: 'End session?', danger: true })) {
            await firebaseService.logout();
            window.location.href = '/';
        }
    };
}
