import { buildResourceForm } from '../../../../common/resource_center/resource_center.js';

const { ipcRenderer } = window.require('electron');
buildResourceForm(document.getElementById('picker'), {
    allowPlaso: new URLSearchParams(location.search).get('lesson') !== '1',
    onSelect: resource => ipcRenderer.send('resources:select', resource),
});
