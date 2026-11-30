import { PassThroughStep } from '../../components/onboarding/PassThroughStep';

/** /onboarding/plan (spec 084): moves on until its own spec (086–088) builds the step. */
export default function Route() {
  return <PassThroughStep step="plan" />;
}
