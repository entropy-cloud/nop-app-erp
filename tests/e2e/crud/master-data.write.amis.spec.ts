import { runAmisFormWrite } from './_helper';

runAmisFormWrite({
  entityName: 'ErpMdPartner',
  route: '/ErpMdPartner-main',
  textFields: {
    code: `AMIS-PARTNER-${Date.now()}`,
    name: 'AMIS Form Write Partner',
    status: true,
  },
  dictFields: [
    { label: ['partnerType'], option: ['客户', 'CUSTOMER', 'Customer'] },
  ],
  editTextField: { name: 'name', value: 'AMIS Form Write UPDATED' },
  verifySelection: 'id',
});
