import { PassThroughStep } from '../../components/onboarding/PassThroughStep';

/** /onboarding/assistant (spec 084): moves on until its own spec (086–088) builds the step. */
export default function Route() {
  return <PassThroughStep step="assistant" />;
}
