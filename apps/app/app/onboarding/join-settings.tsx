import { PassThroughStep } from '../../components/onboarding/PassThroughStep';

/** /onboarding/join-settings (spec 084): moves on until its own spec (085–088) builds the step. */
export default function Route() {
  return <PassThroughStep step="join-settings" />;
}
