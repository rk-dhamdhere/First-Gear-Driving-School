import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowRight, Award, BookOpenCheck, ChevronRight } from 'lucide-react'
import { api } from '@/lib/api'
import { prettyDate, prettyTime, schoolTime } from '@/lib/time'

/** The school's timed mock test. The server marks it and keeps the score. */
export function LearnerMockTest({ canTakeTest, learnerId }: { canTakeTest: boolean; learnerId: string }) {
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const exams = useQuery({ queryKey: ['theory-exams'], queryFn: api.getExams })
  const history = useQuery({ queryKey: ['theory-history', learnerId], queryFn: () => api.getTheoryHistory(learnerId), enabled: canTakeTest })
  const start = useMutation({ mutationFn: api.startExam, onSuccess: () => { setAnswers({}); submit.reset() } })
  const submit = useMutation({ mutationFn: (attemptId: string) => api.submitExam(attemptId, answers), onSuccess: () => start.reset() })
  const attempt = start.data
  const result = submit.data
  const error = exams.error ?? history.error ?? start.error ?? submit.error

  return (
    <>
      {error && <p className="learner-practice-history-empty" role="alert">{error.message}</p>}
      {attempt ? (
        <div className="learner-practice-question">
          <header className="learner-practice-question-header">
            <div><strong>Mock test</strong><span>Submit before {prettyTime(schoolTime(attempt.expires_at))}</span></div>
            <span className="learner-practice-question-count">{Object.keys(answers).length}/{attempt.questions.length}</span>
          </header>
          {attempt.questions.map((question, index) => (
            <fieldset className="learner-mock-question" key={question.id}>
              <legend>{index + 1}. {question.question}</legend>
              {question.options.map((option, optionIndex) => (
                <label key={option}>
                  <input checked={answers[question.id] === optionIndex} name={question.id} onChange={() => setAnswers({ ...answers, [question.id]: optionIndex })} type="radio" />
                  {option}
                </label>
              ))}
            </fieldset>
          ))}
          <button className="learner-practice-next" disabled={submit.isPending} onClick={() => submit.mutate(attempt.id)} type="button">Submit test <ArrowRight size={16} /></button>
        </div>
      ) : result ? (
        <div className="learner-practice-result-screen">
          <span className="learner-practice-result-medal"><Award size={27} /></span>
          <p>{result.passed ? 'PASSED' : 'NOT PASSED YET'}</p>
          <strong>{result.correct_answers} <small>/ {result.total_questions}</small></strong>
          <ul className="learner-mock-answers">
            {result.answers.map((answer) => (
              <li key={answer.question_id}>
                <strong>{answer.chosen_option === answer.correct_option ? 'Correct' : 'Wrong'}: {answer.question}</strong>
                <span>Answer: {answer.options[answer.correct_option]}{answer.explanation && `. ${answer.explanation}`}</span>
              </li>
            ))}
          </ul>
          <button className="learner-practice-text-button" onClick={() => submit.reset()} type="button">Back to practice</button>
        </div>
      ) : canTakeTest && (
        <div className="learner-practice-category-list">
          {exams.data?.map((exam) => (
            <button className="learner-practice-category" disabled={start.isPending} key={exam.id} onClick={() => start.mutate(exam.id)} type="button">
              <span className="learner-practice-category-art"><BookOpenCheck size={28} /></span>
              <span><strong>{exam.title}</strong><small>{exam.question_count} questions · {exam.duration_min} minutes</small><em>Pass mark {exam.pass_percent}%. Your score is saved.</em></span>
              <ChevronRight size={18} />
            </button>
          ))}
        </div>
      )}
      {canTakeTest && (
        <section aria-label="Mock test history" className="learner-practice-history">
          <header><div><h2>Mock test scores</h2><p>Your saved attempts.</p></div><span>{history.data?.attempts.length ?? 0}</span></header>
          {history.data?.attempts.length ? (
            <ul>{history.data.attempts.slice(0, 5).map((item) => (
              <li key={item.attempt_id}><span className="learner-practice-history-icon"><Award size={15} /></span><span><strong>{item.passed ? 'Passed' : 'Not passed'}</strong><small>{prettyDate(item.attempted_at)}</small></span><b>{item.correct_answers}/{item.total_questions}</b></li>
            ))}</ul>
          ) : <p className="learner-practice-history-empty">Finish a mock test to start your score history.</p>}
        </section>
      )}
    </>
  )
}
