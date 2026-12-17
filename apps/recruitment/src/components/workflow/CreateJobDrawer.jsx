import { useRef } from 'react';
import { Modal } from '../common/Modal.jsx';
import Button from '../common/Button.jsx';
import JobForm from './JobForm.jsx';

export { COMPANIES } from './JobForm.jsx';

// Create-only — editing an existing job has its own dedicated page
// (EditJobPage, via the "Edit" action on TAJobsPage/TAJobDetailPage) instead
// of opening inside this modal.
export default function CreateJobDrawer({ open, onClose, onCreate, canSetPostedBy = false, canAssignTa = false }) {
  const formRef = useRef(null);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create a new job"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button icon="Plus" onClick={() => formRef.current?.submit()}>Publish Job</Button>
        </>
      }
    >
      <JobForm ref={formRef} open={open} canSetPostedBy={canSetPostedBy} canAssignTa={canAssignTa} onSubmit={onCreate} />
    </Modal>
  );
}
